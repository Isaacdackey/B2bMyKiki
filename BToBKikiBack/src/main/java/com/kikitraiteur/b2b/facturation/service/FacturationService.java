package com.kikitraiteur.b2b.facturation.service;

import com.kikitraiteur.b2b.commande.data.entity.CommandeSiteEntity;
import com.kikitraiteur.b2b.commande.data.repository.CommandeSiteRepository;
import com.kikitraiteur.b2b.facturation.data.entity.FacturationJournaliereEntity;
import com.kikitraiteur.b2b.facturation.data.repository.FacturationJournaliereRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class FacturationService {

    private static final String ENTREPRISE_INCONNUE = "INCONNUE";

    private final FacturationJournaliereRepository facturationRepository;
    private final CommandeSiteRepository commandeRepository;

    private static String entrepriseKey(String entrepriseId) {
        return entrepriseId != null && !entrepriseId.isBlank() ? entrepriseId : ENTREPRISE_INCONNUE;
    }

    /**
     * Source de vérité : les commandes. Une ligne de facturation d'un jour qui possède des commandes est
     * toujours recalculée à partir d'elles (jamais fusionnée avec un montant stocké). Les lignes stockées
     * sans aucune commande correspondante sont conservées telles quelles (historique).
     */
    public List<FacturationJournaliereEntity> findByEntreprise(String entrepriseId) {
        boolean allEnt = (entrepriseId == null || entrepriseId.isBlank() || "ALL".equalsIgnoreCase(entrepriseId));
        List<FacturationJournaliereEntity> stored = allEnt
                ? facturationRepository.findAll()
                : facturationRepository.findByEntrepriseIdOrderByDateDesc(entrepriseId);
        List<CommandeSiteEntity> commandes = allEnt
                ? commandeRepository.findAll()
                : commandeRepository.findByEntrepriseId(entrepriseId);

        Map<String, FacturationJournaliereEntity> byDateAndEnt = new LinkedHashMap<>();
        for (FacturationJournaliereEntity f : stored) {
            byDateAndEnt.put(entrepriseKey(f.getEntrepriseId()) + "|" + f.getDate(), f);
        }

        Map<String, List<CommandeSiteEntity>> grouped = new LinkedHashMap<>();
        for (CommandeSiteEntity c : commandes) {
            if (c.getDate() == null || c.getDate().isBlank()) continue;
            String key = entrepriseKey(c.getEntrepriseId()) + "|" + c.getDate();
            grouped.computeIfAbsent(key, k -> new ArrayList<>()).add(c);
        }

        for (Map.Entry<String, List<CommandeSiteEntity>> entry : grouped.entrySet()) {
            String key = entry.getKey();
            List<CommandeSiteEntity> cmds = entry.getValue();
            if (cmds.isEmpty()) continue;
            CommandeSiteEntity sample = cmds.get(0);
            int nbLivres = (int) cmds.stream().filter(c -> "LIVRE".equalsIgnoreCase(c.getStatut())).count();
            int nbTotal = cmds.size();
            int montantTotal = cmds.stream().mapToInt(c -> c.getMontantTotal() != null ? c.getMontantTotal() : 0).sum();
            int partEnt = cmds.stream().mapToInt(c -> c.getPartEntreprise() != null ? c.getPartEntreprise() : 0).sum();
            int partEmp = cmds.stream().mapToInt(c -> c.getPartEmploye() != null ? c.getPartEmploye() : 0).sum();

            FacturationJournaliereEntity existing = byDateAndEnt.get(key);
            String statutCalcule = nbLivres == nbTotal && nbTotal > 0 ? "VALIDE" : "EN_COURS";
            // Un statut explicite "FACTURE" posé en base est conservé, sinon le statut est calculé.
            String statut = existing != null && "FACTURE".equalsIgnoreCase(existing.getStatut())
                    ? existing.getStatut()
                    : statutCalcule;

            byDateAndEnt.put(key, FacturationJournaliereEntity.builder()
                    .id(existing != null && existing.getId() != null
                            ? existing.getId()
                            : "fact-" + entrepriseKey(sample.getEntrepriseId()) + "-" + sample.getDate())
                    .entrepriseId(sample.getEntrepriseId())
                    .date(sample.getDate())
                    .dateAffichee(existing != null && existing.getDateAffichee() != null
                            ? existing.getDateAffichee()
                            : sample.getDate())
                    .nbPlatsLivres(nbLivres > 0 ? nbLivres : nbTotal)
                    .nbPresents(nbTotal)
                    .montantTotal(montantTotal)
                    .montantPartEntreprise(partEnt)
                    .montantPartEmploye(partEmp)
                    .statut(statut)
                    .build());
        }

        return byDateAndEnt.values().stream()
                .sorted(Comparator.comparing(FacturationJournaliereEntity::getDate, Comparator.nullsLast(Comparator.reverseOrder())))
                .toList();
    }

    public List<CommandeSiteEntity> findDetailsJour(String entrepriseId, String date) {
        boolean allEnt = (entrepriseId == null || entrepriseId.isBlank() || "ALL".equalsIgnoreCase(entrepriseId));
        return allEnt
                ? commandeRepository.findAll().stream().filter(c -> date.equals(c.getDate())).toList()
                : commandeRepository.findByEntrepriseIdAndDate(entrepriseId, date);
    }

    /**
     * Consolide et persiste en base la facturation journalière pour une date donnée (appelé chaque soir par le job planifié).
     */
    @Transactional
    public int consoliderFacturationDuJour(LocalDate date) {
        String dateIso = date.toString();
        String dateAffichee = date.format(DateTimeFormatter.ofPattern("EEEE d MMMM yyyy", Locale.FRENCH));

        Map<String, List<CommandeSiteEntity>> parEntreprise = new LinkedHashMap<>();
        for (CommandeSiteEntity c : commandeRepository.findAll()) {
            if (dateIso.equals(c.getDate()) && c.getEntrepriseId() != null && !c.getEntrepriseId().isBlank()) {
                parEntreprise.computeIfAbsent(c.getEntrepriseId(), k -> new ArrayList<>()).add(c);
            }
        }

        int count = 0;
        for (Map.Entry<String, List<CommandeSiteEntity>> entry : parEntreprise.entrySet()) {
            String entId = entry.getKey();
            List<CommandeSiteEntity> cmds = entry.getValue();
            int nbLivres = (int) cmds.stream().filter(c -> "LIVRE".equalsIgnoreCase(c.getStatut())).count();
            int nbTotal = cmds.size();
            int montantTotal = cmds.stream().mapToInt(c -> c.getMontantTotal() != null ? c.getMontantTotal() : 0).sum();
            int partEnt = cmds.stream().mapToInt(c -> c.getPartEntreprise() != null ? c.getPartEntreprise() : 0).sum();
            int partEmp = cmds.stream().mapToInt(c -> c.getPartEmploye() != null ? c.getPartEmploye() : 0).sum();

            FacturationJournaliereEntity existing = facturationRepository.findByEntrepriseIdOrderByDateDesc(entId).stream()
                    .filter(f -> dateIso.equals(f.getDate()))
                    .findFirst()
                    .orElse(null);

            String statut = (existing != null && "FACTURE".equalsIgnoreCase(existing.getStatut()))
                    ? existing.getStatut()
                    : (nbTotal > 0 ? "VALIDE" : "EN_COURS");

            FacturationJournaliereEntity entity = FacturationJournaliereEntity.builder()
                    .id(existing != null ? existing.getId() : "fact-" + entId + "-" + dateIso)
                    .entrepriseId(entId)
                    .date(dateIso)
                    .dateAffichee(existing != null && existing.getDateAffichee() != null ? existing.getDateAffichee() : dateAffichee)
                    .nbPlatsLivres(nbLivres > 0 ? nbLivres : nbTotal)
                    .nbPresents(nbTotal)
                    .montantTotal(montantTotal)
                    .montantPartEntreprise(partEnt)
                    .montantPartEmploye(partEmp)
                    .statut(statut)
                    .build();

            facturationRepository.save(entity);
            count++;
        }
        return count;
    }
}
