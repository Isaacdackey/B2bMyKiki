package com.kikitraiteur.b2b.client.web.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

@Data
public class UpdateTauxRequest {
    @NotNull(message = "Le taux de subvention est obligatoire.")
    @Min(value = 0, message = "Le taux doit être >= 0.")
    @Max(value = 100, message = "Le taux doit être <= 100.")
    private Integer tauxSubvention;
}
