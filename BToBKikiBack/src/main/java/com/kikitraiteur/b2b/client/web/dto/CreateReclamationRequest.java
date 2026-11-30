package com.kikitraiteur.b2b.client.web.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class CreateReclamationRequest {
    private String entrepriseId;
    private String siteId;
    private String employeId;
    private String employeNom;
    private String matricule;
    private String departement;
    private String date;
    private String heureDemande;

    @NotBlank(message = "Le motif de la réclamation est obligatoire.")
    private String motif;
}
