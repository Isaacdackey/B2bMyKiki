package com.kikitraiteur.b2b.client.web;

import com.kikitraiteur.b2b.auth.security.AccessGuard;
import com.kikitraiteur.b2b.planning.data.entity.LigneMenuPlanifieEntity;
import com.kikitraiteur.b2b.planning.data.entity.MenuPlanifieJourEntity;
import com.kikitraiteur.b2b.planning.service.PlanningService;
import com.kikitraiteur.b2b.shared.exceptions.BusinessException;
import com.kikitraiteur.b2b.shared.response.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/b2b/planning")
@RequiredArgsConstructor
@Tag(name = "Planning & Menus Hebdomadaires", description = "Programmation des menus par jour, duplication, reconduction et déploiement multi-entreprises")
public class PlanningController {

    private static final String ROLES_PLANNING = "hasAnyRole('SUPER_ADMIN', 'RESPONSABLE_SITE_KIKI')";

    private final PlanningService planningService;
    private final AccessGuard guard;

    @Operation(summary = "Consulter le planning des menus", description = "Retourne les menus planifiés de l'entreprise de l'utilisateur (Super Admin : une entreprise ou toutes).")
    @GetMapping
    public ApiResponse<List<MenuPlanifieJourEntity>> getByEntreprise(@RequestParam(required = false) String entrepriseId) {
        return ApiResponse.ok(planningService.findByEntreprise(guard.resolveEntrepriseId(entrepriseId)));
    }

    @Operation(summary = "Ajouter un plat à un jour du planning", description = "Ajoute un plat du catalogue à un jour donné avec une quantité prévue.")
    @PreAuthorize(ROLES_PLANNING)
    @PostMapping("/ajouter-plat")
    public ApiResponse<MenuPlanifieJourEntity> ajouterPlat(@RequestBody Map<String, Object> body) {
        String entrepriseId = guard.requireEntrepriseId(body.get("entrepriseId") instanceof String s ? s : null);
        String jourNom = body.get("jourNom") instanceof String s ? s : null;
        String platId = body.get("platId") instanceof String s ? s : null;
        if (jourNom == null || jourNom.isBlank() || platId == null || platId.isBlank()) {
            throw new BusinessException("Le jour et le plat sont obligatoires.");
        }
        Integer quantite = body.get("quantitePrevue") instanceof Number n ? n.intValue() : 0;
        return ApiResponse.ok("Plat ajouté au planning", planningService.ajouterPlatAuJour(entrepriseId, jourNom, platId, quantite));
    }

    @Operation(summary = "Dupliquer un menu vers un autre jour", description = "Copie l'ensemble des plats d'un jour source vers un jour cible.")
    @PreAuthorize(ROLES_PLANNING)
    @PostMapping("/dupliquer")
    public ApiResponse<MenuPlanifieJourEntity> dupliquer(@RequestBody Map<String, String> body) {
        String entrepriseId = guard.requireEntrepriseId(body.get("entrepriseId"));
        if (body.get("jourSource") == null || body.get("jourCible") == null) {
            throw new BusinessException("Le jour source et le jour cible sont obligatoires.");
        }
        return ApiResponse.ok("Menu dupliqué", planningService.dupliquerJour(
                entrepriseId,
                body.get("jourSource"),
                body.get("jourCible")
        ));
    }

    @Operation(summary = "Reconduire la semaine (+7 jours)", description = "Reconduit le planning actuel sur la semaine suivante.")
    @PreAuthorize(ROLES_PLANNING)
    @PostMapping("/reconduire-semaine")
    public ApiResponse<List<MenuPlanifieJourEntity>> reconduire(@RequestParam(required = false) String entrepriseId) {
        return ApiResponse.ok("Semaine reconduite (+7 jours)", planningService.reconduireSemaine(guard.requireEntrepriseId(entrepriseId)));
    }

    @Operation(summary = "Déployer le planning global vers toutes les entreprises", description = "Synchronise le planning modèle vers chaque entreprise selon les catégories autorisées par sa convention (Super Admin uniquement).")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @PostMapping("/deployer")
    public ApiResponse<Integer> deployer(@RequestParam String sourceEntrepriseId) {
        int nb = planningService.deployerVersToutesEntreprises(sourceEntrepriseId);
        return ApiResponse.ok("Menu déployé vers " + nb + " entreprise(s)", nb);
    }

    @Operation(summary = "Mettre à jour la quantité prévue d'une ligne", description = "Modifie le nombre de portions prévues pour un plat planifié.")
    @PreAuthorize(ROLES_PLANNING)
    @PatchMapping("/lignes/{ligneId}/quantite")
    public ApiResponse<LigneMenuPlanifieEntity> updateQuantite(@PathVariable String ligneId, @RequestBody Map<String, Integer> body) {
        guard.assertEntreprise(planningService.entrepriseIdOfLigne(ligneId));
        return ApiResponse.ok("Quantité mise à jour", planningService.updateQuantite(ligneId, body.get("quantitePrevue")));
    }

    @Operation(summary = "Supprimer une ligne du planning", description = "Retire un plat d'un jour du planning.")
    @PreAuthorize(ROLES_PLANNING)
    @DeleteMapping("/lignes/{ligneId}")
    public ApiResponse<Void> deleteLigne(@PathVariable String ligneId) {
        guard.assertEntreprise(planningService.entrepriseIdOfLigne(ligneId));
        planningService.deleteLigne(ligneId);
        return ApiResponse.ok("Ligne supprimée", null);
    }
}
