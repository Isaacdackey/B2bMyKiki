import { Component, inject, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { B2bStateService } from '../../../b2b/shared/b2b-state.service';
import { EmployeB2B } from '../../../b2b/shared/b2b.models';

@Component({
  selector: 'app-cuisine-commandes',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './cuisine-commandes.component.html',
  styleUrls: ['../cuisine-shared.css']
})
export class CuisineCommandesComponent {
  b2b = inject(B2bStateService);
  constructor() {
  }

  entreprise = computed(() => this.b2b.currentEntreprise());

  // Utilisateurs du site géré
  simulerScanEmploye(cmdId: string) {
    this.b2b.scannerCommandeSite(cmdId);
  }

  // MARQUER LIVRÉ (Autorisé uniquement si la commande est à l'état 'SCANNE')
  marquerLivre(cmdId: string) {
    this.b2b.marquerCommandeLivree(cmdId);
  }

  // COMMANDES DU JOUR POUR LE SITE
  commandesSite = computed(() => {
    const entId = this.entreprise().id;
    return this.b2b.listeCommandesSite().filter(c => c.entrepriseId === entId);
  });

  filtreStatut = signal<'TOUT' | 'SCANNE' | 'EN_COURS' | 'LIVRE'>('TOUT');

  setFiltreStatut(statut: 'TOUT' | 'SCANNE' | 'EN_COURS' | 'LIVRE') {
    this.filtreStatut.set(statut);
    this.pageCommandes.set(1);
  }

  commandesFiltrees = computed(() => {
    const filtre = this.filtreStatut();
    const base = filtre === 'TOUT'
      ? this.commandesSite()
      : this.commandesSite().filter(c => c.statut === filtre);

    const priorite = (s?: string) => (s === 'SCANNE' ? 0 : s === 'EN_COURS' ? 1 : 2);
    return [...base].sort((a, b) => {
      const pDiff = priorite(a.statut) - priorite(b.statut);
      if (pDiff !== 0) return pDiff;
      const dDiff = (b.date || '').localeCompare(a.date || '');
      if (dDiff !== 0) return dDiff;
      if (a.statut === 'SCANNE') {
        const sDiff = (b.scanneAt || '').localeCompare(a.scanneAt || '');
        if (sDiff !== 0) return sDiff;
      }
      return (b.heure || '').localeCompare(a.heure || '');
    });
  });

  pageCommandes = signal<number>(1);
  readonly pageSizeCommandes = 10;

  totalPagesCommandes = computed(() => Math.max(1, Math.ceil(this.commandesFiltrees().length / this.pageSizeCommandes)));

  pagesArrayCommandes = computed(() => Array.from({ length: this.totalPagesCommandes() }, (_, i) => i + 1));

  commandesSitePaginees = computed(() => {
    const page = Math.min(this.pageCommandes(), this.totalPagesCommandes());
    const start = (page - 1) * this.pageSizeCommandes;
    return this.commandesFiltrees().slice(start, start + this.pageSizeCommandes);
  });

  allerAPageCommandes(p: number) {
    if (p >= 1 && p <= this.totalPagesCommandes()) {
      this.pageCommandes.set(p);
    }
  }

  commandesScanneesCount = computed(() => {
    return this.commandesSite().filter(c => c.statut === 'SCANNE').length;
  });

  commandesLivreesCount = computed(() => {
    return this.commandesSite().filter(c => c.statut === 'LIVRE').length;
  });

  commandesEnAttenteCount = computed(() => {
    return this.commandesSite().filter(c => c.statut === 'EN_COURS').length;
  });

  // Détail d'une commande sélectionnée
  commandeSelectionnee = signal<any | null>(null);

  getPlatsListeCommande(platNom?: string): string[] {
    if (!platNom) return [];
    return platNom.split('+').map(s => s.trim()).filter(Boolean);
  }

  // Commander pour un employé (avec ou sans compte)
  showModalCommandeEmploye = signal<boolean>(false);
  modeSansCompte = signal<boolean>(false);
  rechercheEmploye = signal<string>('');
  employeSelectionne = signal<EmployeB2B | null>(null);
  inviteNom = signal<string>('');
  inviteMatricule = signal<string>('');
  platSelectionneId = signal<string>('');
  quantiteProxy = signal<number>(1);

  platsDisponibles = computed(() => this.b2b.catalogueJour().filter(p => !p.isArchive));

  employesFiltres = computed(() => {
    const q = this.rechercheEmploye().trim().toLowerCase();
    const entId = this.entreprise().id;
    const siteIds = new Set((this.entreprise().sites || []).map(s => s.id));
    const all = this.b2b.listeEmployes().filter(e => e.actif);
    const byEnt = all.filter(e => siteIds.has(e.siteId) || (e as any).entrepriseId === entId || e.siteId === entId);
    const todayIso = new Date().toISOString().slice(0, 10);
    const matriculesDejaCommandes = new Set(
      this.b2b.listeCommandesSite()
        .filter(c => c.date === todayIso)
        .map(c => (c.matricule || '').trim().toLowerCase())
    );
    const list = (byEnt.length > 0 ? byEnt : all).filter(e => {
      if ((e.tauxSubvention ?? 0) <= 0) return true;
      return !matriculesDejaCommandes.has((e.matricule || '').trim().toLowerCase());
    });
    if (!q) return list;
    return list.filter(e =>
      `${e.prenom} ${e.nom}`.toLowerCase().includes(q) ||
      `${e.nom} ${e.prenom}`.toLowerCase().includes(q) ||
      (e.matricule || '').toLowerCase().includes(q)
    );
  });

  onRechercheEmployeChange(val: string) {
    this.rechercheEmploye.set(val);
    const filtres = this.employesFiltres();
    if (filtres.length > 0) {
      const current = this.employeSelectionne();
      if (!current || !filtres.some(e => e.id === current.id)) {
        this.employeSelectionne.set(filtres[0]);
      }
    } else {
      this.employeSelectionne.set(null);
    }
  }

  onSelectEmployeIdChange(empId: string) {
    const found = this.employesFiltres().find(e => e.id === empId) || this.b2b.listeEmployes().find(e => e.id === empId) || null;
    this.employeSelectionne.set(found);
  }

  ouvrirModalCommandeEmploye() {
    this.modeSansCompte.set(false);
    this.rechercheEmploye.set('');
    const firstEmp = this.employesFiltres()[0] || null;
    this.employeSelectionne.set(firstEmp);
    this.inviteNom.set('');
    this.inviteMatricule.set('');
    this.quantiteProxy.set(1);
    const firstPlat = this.platsDisponibles()[0];
    this.platSelectionneId.set(firstPlat?.id || '');
    this.showModalCommandeEmploye.set(true);
  }

  validerCommandePourEmploye() {
    const plat = this.platsDisponibles().find(p => p.id === this.platSelectionneId());
    if (!plat) {
      this.b2b.showToast('Veuillez sélectionner un plat.', 'error');
      return;
    }

    let matricule = '';
    let employeNom = '';
    let taux = 0;

    if (this.modeSansCompte()) {
      employeNom = this.inviteNom().trim();
      matricule = this.inviteMatricule().trim() || `INV-${Date.now().toString().slice(-4)}`;
      if (!employeNom) {
        this.b2b.showToast('Veuillez saisir le nom du collaborateur.', 'error');
        return;
      }
    } else {
      const emp = this.employeSelectionne();
      if (!emp) {
        this.b2b.showToast('Veuillez sélectionner un employé dans la liste ou passer en mode sans compte.', 'error');
        return;
      }
      matricule = emp.matricule;
      employeNom = `${emp.prenom} ${emp.nom}`;
      taux = emp.tauxSubvention;
    }

    const qte = Math.max(1, this.quantiteProxy());
    const montantTotal = (plat.prixUnitaire || 0) * qte;
    const partEntreprise = Math.round((montantTotal * taux) / 100);
    const partEmploye = Math.max(0, montantTotal - partEntreprise);
    const codeCommande = `CMD-SITE-${Date.now().toString().slice(-6)}`;

    this.b2b.enregistrerCommandeSite({
      codeCommande,
      platNom: qte > 1 ? `${plat.nom} (x${qte})` : plat.nom,
      categorie: plat.categorie,
      montantTotal,
      partEntreprise,
      partEmploye,
      matricule,
      employeNom,
      tauxSubvention: taux
    });

    this.showModalCommandeEmploye.set(false);
  }

}
