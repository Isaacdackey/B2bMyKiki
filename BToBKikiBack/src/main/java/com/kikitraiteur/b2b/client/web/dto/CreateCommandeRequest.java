package com.kikitraiteur.b2b.client.web.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class CreateCommandeRequest {
    private String codeCommande;
    private String entrepriseId;
    private String entrepriseNom;
    private String siteId;
    private String siteNom;
    private String matricule;
    private String employeNom;
    private String categorie;

    @NotBlank(message = "Le nom du plat est obligatoire.")
    private String platNom;

    private String date;
    private String heure;

    @Min(0)
    private Integer montantTotal;

    @Min(0)
    private Integer partEntreprise;

    @Min(0)
    private Integer partEmploye;

    @Min(0)
    private Integer tauxSubventionApplique;

    private String qrCode;
}
