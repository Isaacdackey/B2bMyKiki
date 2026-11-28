package com.kikitraiteur.b2b.shared.jobs;

import com.kikitraiteur.b2b.auth.repository.PasswordResetTokenRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;

/** Tâches planifiées de maintenance (fuseau Africa/Dakar). */
@Slf4j
@Component
@RequiredArgsConstructor
public class MaintenanceJobs {

    private final PasswordResetTokenRepository passwordResetTokenRepository;

    /** Chaque nuit à 03h30 : purge des jetons de réinitialisation de mot de passe expirés depuis plus de 24h. */
    @Scheduled(cron = "0 30 3 * * *", zone = "Africa/Dakar")
    @Transactional
    public void purgerJetonsReinitialisationExpires() {
        long supprimes = passwordResetTokenRepository.deleteByExpiresAtBefore(LocalDateTime.now().minusDays(1));
        if (supprimes > 0) {
            log.info("Maintenance : {} jeton(s) de réinitialisation expiré(s) supprimé(s).", supprimes);
        }
    }
}
