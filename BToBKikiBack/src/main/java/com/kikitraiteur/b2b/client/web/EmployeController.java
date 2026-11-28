package com.kikitraiteur.b2b.client.web;

import com.kikitraiteur.b2b.auth.entity.UserEntity;
import com.kikitraiteur.b2b.auth.security.AccessGuard;
import com.kikitraiteur.b2b.entreprise.data.entity.EmployeEntity;
import com.kikitraiteur.b2b.entreprise.service.EmployeService;
import com.kikitraiteur.b2b.shared.response.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/b2b/employes")
@RequiredArgsConstructor
@Tag(name = "Employés & Subventions", description = "Annuaire des collaborateurs, import massif CSV/Excel et gestion des taux de prise en charge")
public class EmployeController {

    private static final String ROLES_GESTION = "hasAnyRole('SUPER_ADMIN', 'RESPONSABLE_ENTREPRISE', 'RESPONSABLE_SITE_KIKI')";

    private final EmployeService employeService;
    private final AccessGuard guard;

    @Operation(summary = "Lister les employés", description = "Retourne les collaborateurs de l'entreprise de l'utilisateur. Un salarié ne voit que sa propre fiche.")
    @GetMapping
    public ApiResponse<List<EmployeEntity>> getAll(@RequestParam(required = false) String entrepriseId) {
        UserEntity me = guard.currentUser();
        List<EmployeEntity> employes = employeService.findAll(guard.resolveEntrepriseId(entrepriseId));
        if (guard.isSalarie(me)) {
            employes = employes.stream()
                    .filter(e -> (e.getEmail() != null && e.getEmail().equalsIgnoreCase(me.getEmail()))
                            || (e.getMatricule() != null && me.getMatricule() != null
                                && e.getMatricule().equalsIgnoreCase(me.getMatricule())))
                    .toList();
        }
        return ApiResponse.ok(employes);
    }

    @Operation(summary = "Créer un employé", description = "Ajoute un nouveau collaborateur à l'annuaire de l'entreprise.")
    @PreAuthorize(ROLES_GESTION)
    @PostMapping
    public ApiResponse<EmployeEntity> create(@RequestBody EmployeEntity emp) {
        rattacherEntreprise(emp);
        return ApiResponse.ok("Employé enregistré", employeService.create(emp));
    }

    @Operation(summary = "Importer des employés en masse", description = "Enregistre un lot de collaborateurs importés depuis un fichier CSV/Excel.")
    @PreAuthorize(ROLES_GESTION)
    @PostMapping("/import")
    public ApiResponse<List<EmployeEntity>> importBatch(@RequestBody List<EmployeEntity> employes) {
        employes.forEach(this::rattacherEntreprise);
        List<EmployeEntity> saved = employeService.importBatch(employes);
        return ApiResponse.ok(saved.size() + " employé(s) importé(s)", saved);
    }

    @Operation(summary = "Modifier le taux de subvention", description = "Met à jour le taux de prise en charge (0 à 100%) d'un employé.")
    @PreAuthorize(ROLES_GESTION)
    @PatchMapping("/{id}/taux")
    public ApiResponse<EmployeEntity> updateTaux(@PathVariable String id, @RequestBody Map<String, Integer> body) {
        guard.assertEntreprise(employeService.findById(id).getEntrepriseId());
        return ApiResponse.ok("Taux mis à jour", employeService.updateTauxSubvention(id, body.get("tauxSubvention")));
    }

    @Operation(summary = "Activer / Désactiver un employé", description = "Bascule le statut actif/inactif d'un collaborateur.")
    @PreAuthorize(ROLES_GESTION)
    @PatchMapping("/{id}/toggle-actif")
    public ApiResponse<EmployeEntity> toggleActif(@PathVariable String id) {
        guard.assertEntreprise(employeService.findById(id).getEntrepriseId());
        return ApiResponse.ok("Statut employé modifié", employeService.toggleActif(id));
    }

    /** Hors Super Admin, l'employé est toujours rattaché à l'entreprise de l'utilisateur connecté. */
    private void rattacherEntreprise(EmployeEntity emp) {
        UserEntity me = guard.currentUser();
        if (!guard.isSuperAdmin(me)) {
            emp.setEntrepriseId(guard.requireEntrepriseId(emp.getEntrepriseId()));
        }
    }
}
