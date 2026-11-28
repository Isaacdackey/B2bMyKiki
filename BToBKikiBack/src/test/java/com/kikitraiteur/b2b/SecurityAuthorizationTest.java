package com.kikitraiteur.b2b;

import com.kikitraiteur.b2b.auth.entity.RoleName;
import com.kikitraiteur.b2b.auth.entity.UserEntity;
import com.kikitraiteur.b2b.auth.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class SecurityAuthorizationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private UserRepository userRepository;

    @BeforeEach
    void setupUsers() {
        if (userRepository.findByEmailIgnoreCase("salarie@test.sn").isEmpty()) {
            userRepository.save(UserEntity.builder()
                    .email("salarie@test.sn")
                    .password("encoded")
                    .nomComplet("Salarié Test")
                    .entrepriseId("ent-001")
                    .role(RoleName.SALARIE_CONVENTIONNE)
                    .actif(true)
                    .build());
        }
        if (userRepository.findByEmailIgnoreCase("rh@test.sn").isEmpty()) {
            userRepository.save(UserEntity.builder()
                    .email("rh@test.sn")
                    .password("encoded")
                    .nomComplet("RH Test")
                    .entrepriseId("ent-001")
                    .role(RoleName.RESPONSABLE_ENTREPRISE)
                    .actif(true)
                    .build());
        }
        if (userRepository.findByEmailIgnoreCase("admin@test.sn").isEmpty()) {
            userRepository.save(UserEntity.builder()
                    .email("admin@test.sn")
                    .password("encoded")
                    .nomComplet("Super Admin Test")
                    .role(RoleName.SUPER_ADMIN)
                    .actif(true)
                    .build());
        }
    }

    @Test
    void nonAuthentifie_recoit401() throws Exception {
        mockMvc.perform(get("/api/v1/b2b/commandes"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @WithMockUser(username = "salarie@test.sn", roles = "SALARIE_CONVENTIONNE")
    void salarie_recoit403SurEndpointsSensibles() throws Exception {
        mockMvc.perform(get("/api/v1/b2b/facturation"))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/v1/b2b/employes")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nom\":\"Test\",\"prenom\":\"User\"}"))
                .andExpect(status().isForbidden());

        mockMvc.perform(patch("/api/v1/b2b/commandes/cmd-1/livrer"))
                .andExpect(status().isForbidden());

        mockMvc.perform(patch("/api/v1/b2b/reclamations/rec-1/debloquer"))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/v1/b2b/planning/ajouter-plat")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(username = "rh@test.sn", roles = "RESPONSABLE_ENTREPRISE")
    void rh_recoit403SiAccesAutreEntreprise() throws Exception {
        mockMvc.perform(get("/api/v1/b2b/facturation").param("entrepriseId", "ent-999"))
                .andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(username = "admin@test.sn", roles = "SUPER_ADMIN")
    void superAdmin_accedeFacturation() throws Exception {
        mockMvc.perform(get("/api/v1/b2b/facturation"))
                .andExpect(status().isOk());
    }
}
