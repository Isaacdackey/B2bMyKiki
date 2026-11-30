package com.kikitraiteur.b2b.shared.jobs;

import com.kikitraiteur.b2b.auth.repository.PasswordResetTokenRepository;
import com.kikitraiteur.b2b.commande.service.CommandeService;
import com.kikitraiteur.b2b.facturation.service.FacturationService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;

/** Tâches planifiées de maintenance, clôture et facturation (fuseau Africa/Dakar). */
@Slf4j
@Component
@RequiredArgsConstructor
public class MaintenanceJobs {

    private final PasswordResetTokenRepository passwordResetTokenRepository;
    private final FacturationService facturationService;
    private final CommandeService commandeService;

    /** Chaque soir à 23h55 : consolidation de la facturation du jour et clôture des commandes non retirées. */
    @Scheduled(cron = "0 55 23 * * *", zone = "Africa/Dakar")
    public void clotureEtFacturationJournaliere() {
        LocalDate today = LocalDate.now();
        int nbFactures = facturationService.consoliderFacturationDuJour(today);
        int nbCloturees = commandeService.cloturerCommandesNonRetirees(today);
        if (nbFactures > 0 || nbCloturees > 0) {
            log.info("Clôture journalière {} : {} relevé(s) consolidé(s), {} commande(s) non retirée(s) clôturée(s).",
                    today, nbFactures, nbCloturees);
        }
    }

    /** Chaque nuit à 03h30 : purge des jetons de réinitialisation de mot de passe expirés depuis plus de 24h. */
    @Scheduled(cron = "0 30 3 * * *", zone = "Africa/Dakar")
    @Transactional
    public void purgerJetonsReinitialisationExpires() {
        long supprimes = passwordResetTokenRepository.deleteByExpiresAtBefore(LocalDateTime.now().minusDays(1));
        if (supprimes > 0) {
            log.info("Maintenance : {} jeton(s) de réinitialisation expiré(s) supprimé(s).", supprimes);
        }
    }
}
