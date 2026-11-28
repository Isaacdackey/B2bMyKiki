package com.kikitraiteur.b2b.auth.security;

import com.kikitraiteur.b2b.auth.entity.RoleName;
import com.kikitraiteur.b2b.auth.entity.UserEntity;
import com.kikitraiteur.b2b.auth.repository.UserRepository;
import com.kikitraiteur.b2b.shared.exceptions.BusinessException;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

/**
 * Contrôle de périmètre côté serveur : un utilisateur non Super Admin ne peut lire ou modifier
 * que les données de sa propre entreprise (jamais celles d'une autre, quel que soit le paramètre reçu).
 */
@Component
@RequiredArgsConstructor
public class AccessGuard {

    private final UserRepository userRepository;

    public UserEntity currentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || auth.getName() == null
                || "anonymousUser".equals(auth.getName())) {
            throw new AuthenticationCredentialsNotFoundException("Authentification requise.");
        }
        return userRepository.findByEmailIgnoreCase(auth.getName())
                .orElseThrow(() -> new AuthenticationCredentialsNotFoundException("Compte introuvable."));
    }

    public boolean isSuperAdmin(UserEntity user) {
        return user.getRole() == RoleName.SUPER_ADMIN;
    }

    public boolean isSalarie(UserEntity user) {
        return user.getRole() == RoleName.SALARIE_CONVENTIONNE || user.getRole() == RoleName.SALARIE_AUTONOME;
    }

    public static boolean isAll(String value) {
        return value == null || value.isBlank()
                || "ALL".equalsIgnoreCase(value.trim())
                || "TOUTES".equalsIgnoreCase(value.trim());
    }

    /**
     * Résout l'entreprise effective d'une requête de lecture.
     * Super Admin : la valeur demandée (ou {@code null} = toutes les entreprises).
     * Autres rôles : toujours leur propre entreprise ; une autre entreprise explicitement demandée est refusée.
     */
    public String resolveEntrepriseId(String requested) {
        UserEntity user = currentUser();
        if (isSuperAdmin(user)) {
            return isAll(requested) ? null : requested.trim();
        }
        String mine = user.getEntrepriseId();
        if (mine == null || mine.isBlank()) {
            throw new AccessDeniedException("Aucune entreprise n'est rattachée à ce compte.");
        }
        if (!isAll(requested) && !mine.equalsIgnoreCase(requested.trim())) {
            throw new AccessDeniedException("Accès refusé aux données d'une autre entreprise.");
        }
        return mine;
    }

    /** Comme {@link #resolveEntrepriseId(String)} mais l'entreprise est obligatoire (opérations d'écriture). */
    public String requireEntrepriseId(String requested) {
        String id = resolveEntrepriseId(requested);
        if (id == null) {
            throw new BusinessException("L'identifiant de l'entreprise est obligatoire.");
        }
        return id;
    }

    /** Vérifie que la ressource (portant cet entrepriseId) appartient bien au périmètre de l'utilisateur. */
    public void assertEntreprise(String entrepriseId) {
        UserEntity user = currentUser();
        if (isSuperAdmin(user)) {
            return;
        }
        String mine = user.getEntrepriseId();
        if (mine == null || mine.isBlank() || entrepriseId == null || !mine.equalsIgnoreCase(entrepriseId.trim())) {
            throw new AccessDeniedException("Accès refusé aux données d'une autre entreprise.");
        }
    }
}
