package com.kikitraiteur.b2b.client.web;

import com.kikitraiteur.b2b.auth.security.AccessGuard;
import com.kikitraiteur.b2b.client.web.dto.CreateReclamationRequest;
import com.kikitraiteur.b2b.commande.data.entity.ReclamationCutOffEntity;
import com.kikitraiteur.b2b.commande.service.CommandeService;
import com.kikitraiteur.b2b.shared.response.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/b2b/reclamations")
@RequiredArgsConstructor
@Tag(name = "Réclamations Cut-Off", description = "Demandes de déblocage après dépassement d'heure limite et validation par l'Admin Site")
public class ReclamationController {

    private final CommandeService commandeService;
    private final AccessGuard guard;

    @Operation(summary = "Lister les réclamations", description = "Retourne les réclamations cut-off de l'entreprise de l'utilisateur (Super Admin : toutes ou une entreprise).")
    @GetMapping
    public ApiResponse<List<ReclamationCutOffEntity>> getAll(@RequestParam(required = false) String entrepriseId) {
        return ApiResponse.ok(commandeService.findReclamations(guard.resolveEntrepriseId(entrepriseId)));
    }

    @Operation(summary = "Soumettre une réclamation cut-off", description = "Permet à un employé de demander un déblocage exceptionnel après l'heure limite.")
    @PostMapping
    public ApiResponse<ReclamationCutOffEntity> create(@Valid @RequestBody CreateReclamationRequest req) {
        ReclamationCutOffEntity rec = ReclamationCutOffEntity.builder()
                .entrepriseId(guard.requireEntrepriseId(req.getEntrepriseId()))
                .siteId(req.getSiteId())
                .employeId(req.getEmployeId())
                .employeNom(req.getEmployeNom())
                .matricule(req.getMatricule())
                .departement(req.getDepartement())
                .date(req.getDate())
                .heureDemande(req.getHeureDemande())
                .motif(req.getMotif())
                .build();
        return ApiResponse.ok("Réclamation transmise", commandeService.createReclamation(rec));
    }

    @Operation(summary = "Débloquer un employé", description = "Approuve une réclamation cut-off pour autoriser la commande du jour (Responsable de site Kiki ou Super Admin).")
    @PreAuthorize("hasAnyRole('SUPER_ADMIN', 'RESPONSABLE_SITE_KIKI')")
    @PatchMapping("/{id}/debloquer")
    public ApiResponse<ReclamationCutOffEntity> debloquer(@PathVariable String id) {
        guard.assertEntreprise(commandeService.findReclamationById(id).getEntrepriseId());
        String responsable = guard.currentUser().getNomComplet();
        return ApiResponse.ok("Employé débloqué pour aujourd'hui", commandeService.debloquerReclamation(id, responsable));
    }
}
