package com.kikitraiteur.b2b.client.web;

import com.kikitraiteur.b2b.auth.entity.UserEntity;
import com.kikitraiteur.b2b.auth.security.AccessGuard;
import com.kikitraiteur.b2b.client.web.dto.CreateCommandeRequest;
import com.kikitraiteur.b2b.commande.data.entity.CommandeSiteEntity;
import com.kikitraiteur.b2b.commande.service.CommandeService;
import com.kikitraiteur.b2b.shared.response.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/b2b/commandes")
@RequiredArgsConstructor
@Tag(name = "Commandes & QR Retrait", description = "Prise de commande, validation cut-off, scan QR cantine et remise des repas")
public class CommandeController {

    private final CommandeService commandeService;
    private final AccessGuard guard;

    @Operation(summary = "Lister les commandes d'une entreprise", description = "Retourne les commandes de l'entreprise de l'utilisateur (le Super Admin peut cibler une entreprise ou toutes).")
    @GetMapping
    public ApiResponse<List<CommandeSiteEntity>> getAll(
            @RequestParam(required = false) String entrepriseId,
            @RequestParam(required = false) String date) {
        return ApiResponse.ok(commandeService.findCommandes(guard.resolveEntrepriseId(entrepriseId), date));
    }

    @Operation(summary = "Créer ou mettre à jour une commande", description = "Enregistre une commande dans l'entreprise de l'utilisateur (valide le cut-off et les catégories autorisées côté serveur).")
    @PostMapping
    public ApiResponse<CommandeSiteEntity> create(@Valid @RequestBody CreateCommandeRequest req) {
        CommandeSiteEntity cmd = CommandeSiteEntity.builder()
                .codeCommande(req.getCodeCommande())
                .entrepriseId(guard.requireEntrepriseId(req.getEntrepriseId()))
                .entrepriseNom(req.getEntrepriseNom())
                .siteId(req.getSiteId())
                .siteNom(req.getSiteNom())
                .matricule(req.getMatricule())
                .employeNom(req.getEmployeNom())
                .categorie(req.getCategorie())
                .platNom(req.getPlatNom())
                .date(req.getDate())
                .heure(req.getHeure())
                .montantTotal(req.getMontantTotal())
                .partEntreprise(req.getPartEntreprise())
                .partEmploye(req.getPartEmploye())
                .tauxSubventionApplique(req.getTauxSubventionApplique())
                .qrCode(req.getQrCode())
                .build();
        return ApiResponse.ok("Commande enregistrée", commandeService.createCommande(cmd));
    }

    @Operation(summary = "Scanner le QR Code d'une commande", description = "Passe le statut de la commande à SCANNE (À livrer au comptoir).")
    @PatchMapping("/{id}/scanner")
    public ApiResponse<CommandeSiteEntity> scanner(@PathVariable String id) {
        CommandeSiteEntity cmd = commandeService.findByIdOrCode(id);
        guard.assertEntreprise(cmd.getEntrepriseId());
        UserEntity me = guard.currentUser();
        if (guard.isSalarie(me)) {
            boolean matchMatricule = me.getMatricule() != null && cmd.getMatricule() != null
                    && me.getMatricule().equalsIgnoreCase(cmd.getMatricule());
            boolean matchNom = me.getNomComplet() != null && cmd.getEmployeNom() != null
                    && me.getNomComplet().equalsIgnoreCase(cmd.getEmployeNom());
            if (!matchMatricule && !matchNom) {
                throw new AccessDeniedException("Vous ne pouvez scanner que votre propre commande.");
            }
        }
        return ApiResponse.ok("QR Cantine scanné", commandeService.scannerCommande(id));
    }

    @Operation(summary = "Marquer une commande comme livrée", description = "Passe le statut de la commande de SCANNE à LIVRE (Responsable de site Kiki ou Super Admin).")
    @PreAuthorize("hasAnyRole('SUPER_ADMIN', 'RESPONSABLE_SITE_KIKI')")
    @PatchMapping("/{id}/livrer")
    public ApiResponse<CommandeSiteEntity> livrer(@PathVariable String id) {
        guard.assertEntreprise(commandeService.findByIdOrCode(id).getEntrepriseId());
        return ApiResponse.ok("Commande marquée livrée", commandeService.marquerLivree(id));
    }
}
