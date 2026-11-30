package com.kikitraiteur.b2b.client.web.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class CreateEmployeRequest {
    private String matricule;

    @NotBlank(message = "Le nom est obligatoire.")
    private String nom;

    @NotBlank(message = "Le prénom est obligatoire.")
    private String prenom;

    private String email;
    private String telephone;
    private String entrepriseId;
    private String siteId;
    private String siteNom;
    private String departement;

    @Min(0)
    @Max(100)
    private Integer tauxSubvention;
}
