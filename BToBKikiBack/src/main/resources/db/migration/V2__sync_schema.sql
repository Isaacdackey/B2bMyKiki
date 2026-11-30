-- ============================================================================
-- V2__sync_schema.sql
-- Synchronisation DDL idempotente entre V1__init_schema.sql et les entités JPA
-- ============================================================================

CREATE TABLE IF NOT EXISTS b2b_facturation_journaliere (
    id VARCHAR(255) PRIMARY KEY,
    entreprise_id VARCHAR(255),
    date VARCHAR(64),
    date_affichee VARCHAR(255),
    nb_plats_livres INTEGER,
    nb_presents INTEGER,
    montant_total INTEGER,
    montant_part_entreprise INTEGER,
    montant_part_employe INTEGER,
    statut VARCHAR(64) DEFAULT 'EN_COURS'
);

ALTER TABLE b2b_plats
    ADD COLUMN IF NOT EXISTS garniture VARCHAR(255);

ALTER TABLE b2b_commandes_site
    ADD COLUMN IF NOT EXISTS site_id VARCHAR(255),
    ADD COLUMN IF NOT EXISTS site_nom VARCHAR(255),
    ADD COLUMN IF NOT EXISTS taux_subvention_applique INTEGER,
    ADD COLUMN IF NOT EXISTS qr_code VARCHAR(255);

ALTER TABLE b2b_reclamations_cutoff
    ADD COLUMN IF NOT EXISTS site_id VARCHAR(255),
    ADD COLUMN IF NOT EXISTS employe_id VARCHAR(255),
    ADD COLUMN IF NOT EXISTS departement VARCHAR(255);
