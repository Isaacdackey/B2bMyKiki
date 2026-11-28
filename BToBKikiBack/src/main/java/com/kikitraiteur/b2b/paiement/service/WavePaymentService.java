package com.kikitraiteur.b2b.paiement.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kikitraiteur.b2b.paiement.entity.PaiementWaveEntity;
import com.kikitraiteur.b2b.paiement.repository.PaiementWaveRepository;
import com.kikitraiteur.b2b.shared.exceptions.BusinessException;
import com.kikitraiteur.b2b.shared.exceptions.ResourceNotFoundException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDateTime;
import java.util.HexFormat;
import java.util.Map;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class WavePaymentService {

    private static final String WAVE_CHECKOUT_URL = "https://api.wave.com/v1/checkout/sessions";

    private final PaiementWaveRepository paiementRepository;

    @Value("${app.wave.mode:SIMULATION}")
    private String waveMode;

    @Value("${app.wave.api-key:}")
    private String waveApiKey;

    @Value("${app.wave.webhook-secret:}")
    private String waveWebhookSecret;

    @Value("${app.frontend.url:https://btob-kiki.vercel.app}")
    private String frontendUrl;

    public String getMode() {
        return "LIVE".equalsIgnoreCase(waveMode) ? "LIVE" : "SIMULATION";
    }

    public PaiementWaveEntity initierCheckout(
            String commandeId,
            String entrepriseId,
            String employeMatricule,
            String employeNom,
            Integer montantTotal,
            Integer partEntreprise,
            Integer partEmploye
    ) {
        int reste = partEmploye != null ? Math.max(0, partEmploye) : 0;
        String id = "pay-" + UUID.randomUUID().toString().substring(0, 10);
        String mode = getMode();

        if (reste == 0) {
            return paiementRepository.save(PaiementWaveEntity.builder()
                    .id(id)
                    .commandeId(commandeId)
                    .entrepriseId(entrepriseId)
                    .employeMatricule(employeMatricule)
                    .employeNom(employeNom)
                    .montantTotal(montantTotal)
                    .partEntreprise(partEntreprise)
                    .partEmploye(0)
                    .statut("PAYEE")
                    .mode(mode)
                    .createdAt(LocalDateTime.now())
                    .paidAt(LocalDateTime.now())
                    .build());
        }

        if ("LIVE".equals(mode)) {
            if (waveApiKey == null || waveApiKey.isBlank()) {
                throw new BusinessException("WAVE_API_KEY manquante pour le mode LIVE.");
            }
            String base = frontendUrl.replaceAll("/+$", "");
            Map<String, Object> body = Map.of(
                    "amount", String.valueOf(reste),
                    "currency", "XOF",
                    "client_reference", commandeId != null ? commandeId : id,
                    "success_url", base + "/b2b/employe/commandes?wave=success&ref=" + id,
                    "error_url", base + "/b2b/employe/menu?wave=error&ref=" + id
            );
            @SuppressWarnings("unchecked")
            Map<String, Object> waveRes = RestClient.create().post()
                    .uri(WAVE_CHECKOUT_URL)
                    .header("Authorization", "Bearer " + waveApiKey.trim())
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(body)
                    .retrieve()
                    .body(Map.class);

            String sessionId = waveRes != null ? String.valueOf(waveRes.get("id")) : id;
            String launchUrl = waveRes != null ? String.valueOf(waveRes.get("wave_launch_url")) : "";

            return paiementRepository.save(PaiementWaveEntity.builder()
                    .id(id)
                    .commandeId(commandeId)
                    .entrepriseId(entrepriseId)
                    .employeMatricule(employeMatricule)
                    .employeNom(employeNom)
                    .montantTotal(montantTotal)
                    .partEntreprise(partEntreprise)
                    .partEmploye(reste)
                    .statut("EN_ATTENTE_PAIEMENT")
                    .mode("LIVE")
                    .waveSessionId(sessionId)
                    .waveLaunchUrl(launchUrl)
                    .createdAt(LocalDateTime.now())
                    .build());
        }

        // Mode SIMULATION (Standby)
        String simSessionId = "sim-wave-" + UUID.randomUUID().toString().substring(0, 8);
        String base = frontendUrl.replaceAll("/+$", "");
        return paiementRepository.save(PaiementWaveEntity.builder()
                .id(id)
                .commandeId(commandeId)
                .entrepriseId(entrepriseId)
                .employeMatricule(employeMatricule)
                .employeNom(employeNom)
                .montantTotal(montantTotal)
                .partEntreprise(partEntreprise)
                .partEmploye(reste)
                .statut("EN_ATTENTE_PAIEMENT")
                .mode("SIMULATION")
                .waveSessionId(simSessionId)
                .waveLaunchUrl(base + "/b2b/employe/menu?waveSim=" + id)
                .createdAt(LocalDateTime.now())
                .build());
    }

    public PaiementWaveEntity findById(String id) {
        return paiementRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Paiement introuvable : " + id));
    }

    public PaiementWaveEntity confirmerSimulation(String paiementId) {
        if (!"SIMULATION".equals(getMode())) {
            throw new BusinessException("Confirmation simulée désactivée en mode LIVE.");
        }
        PaiementWaveEntity p = findById(paiementId);
        p.setStatut("PAYEE");
        p.setPaidAt(LocalDateTime.now());
        return paiementRepository.save(p);
    }

    public void traiterWebhook(String signatureHeader, String authorizationHeader, String rawBody) {
        if ("LIVE".equals(getMode())) {
            if (waveWebhookSecret == null || waveWebhookSecret.isBlank()) {
                throw new BusinessException("WAVE_WEBHOOK_SECRET non configuré en mode LIVE.");
            }
            if (!verifierSignatureWave(signatureHeader, authorizationHeader, rawBody, waveWebhookSecret.trim())) {
                throw new AccessDeniedException("Signature webhook Wave invalide ou manquante.");
            }
        }
        if (rawBody == null || rawBody.isBlank()) {
            return;
        }
        try {
            JsonNode root = new ObjectMapper().readTree(rawBody);
            JsonNode idNode = root.path("data").path("id");
            if (!idNode.isMissingNode() && !idNode.isNull()) {
                String sessionId = idNode.asText();
                paiementRepository.findByWaveSessionId(sessionId).ifPresent(p -> {
                    p.setStatut("PAYEE");
                    p.setPaidAt(LocalDateTime.now());
                    paiementRepository.save(p);
                    log.info("Paiement Wave {} confirmé via webhook.", p.getId());
                });
            }
        } catch (Exception e) {
            throw new BusinessException("Payload webhook Wave invalide.");
        }
    }

    private boolean verifierSignatureWave(String signatureHeader, String authorizationHeader, String rawBody, String secret) {
        if (authorizationHeader != null && authorizationHeader.startsWith("Bearer ")) {
            String token = authorizationHeader.substring(7).trim();
            if (MessageDigest.isEqual(token.getBytes(StandardCharsets.UTF_8), secret.getBytes(StandardCharsets.UTF_8))) {
                return true;
            }
        }
        if (signatureHeader == null || signatureHeader.isBlank() || rawBody == null) {
            return false;
        }
        // Format Wave-Signature : "t=<timestamp>,v1=<hmac_hex>" ou signature hex directe
        String timestamp = "";
        String providedHmac = signatureHeader.trim();
        for (String part : signatureHeader.split(",")) {
            String[] kv = part.trim().split("=", 2);
            if (kv.length == 2) {
                if ("t".equalsIgnoreCase(kv[0].trim())) timestamp = kv[1].trim();
                if ("v1".equalsIgnoreCase(kv[0].trim())) providedHmac = kv[1].trim();
            }
        }
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            String payloadToSign = timestamp.isEmpty() ? rawBody : (timestamp + rawBody);
            String expectedHex = HexFormat.of().formatHex(mac.doFinal(payloadToSign.getBytes(StandardCharsets.UTF_8)));
            return MessageDigest.isEqual(
                    expectedHex.toLowerCase().getBytes(StandardCharsets.UTF_8),
                    providedHmac.toLowerCase().getBytes(StandardCharsets.UTF_8)
            );
        } catch (Exception e) {
            return false;
        }
    }
}
