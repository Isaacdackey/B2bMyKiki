import { Component, inject, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { B2bStateService } from '../../../b2b/shared/b2b-state.service';
import { EmployeB2B } from '../../../b2b/shared/b2b.models';

@Component({
  selector: 'app-cuisine-reclamations',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './cuisine-reclamations.component.html',
  styleUrls: ['../cuisine-shared.css']
})
export class CuisineReclamationsComponent {
  b2b = inject(B2bStateService);
  private readonly todayIso = new Date().toISOString().slice(0, 10);

  constructor() {
  }

  entreprise = computed(() => this.b2b.currentEntreprise());

  // Réclamations soumises pour l'entreprise
  reclamations = computed(() => {
    const entId = this.entreprise().id;
    return this.b2b.listeReclamations().filter(r => r.entrepriseId === entId);
  });

  reclamationsEnAttenteCount = computed(() => {
    return this.reclamations().filter(r => r.statut === 'EN_ATTENTE').length;
  });

  // Collaborateurs actifs du site/entreprise
  employesSiteActifs = computed(() => {
    const ent = this.entreprise();
    const siteIds = new Set((ent.sites || []).map(s => s.id));
    const actifs = this.b2b.listeEmployes().filter(e => e.actif);
    const matched = actifs.filter(e => siteIds.has(e.siteId) || (e as any).entrepriseId === ent.id || e.siteId === ent.id);
    return matched.length > 0 ? matched : actifs;
  });

  // Collaborateurs qui n'ont pas encore passé commande aujourd'hui
  employesNonCommandesAujourdhui = computed(() => {
    const entId = this.entreprise().id;
    const cmdsAujourdhui = this.b2b.listeCommandesSite().filter(
      c => (!c.entrepriseId || c.entrepriseId === entId) && c.date === this.todayIso
    );
    const matsAyantCommande = new Set(cmdsAujourdhui.map(c => (c.matricule || '').trim().toLowerCase()).filter(Boolean));
    const nomsAyantCommande = new Set(cmdsAujourdhui.map(c => (c.employeNom || '').trim().toLowerCase()).filter(Boolean));

    return this.employesSiteActifs().filter(emp => {
      const mat = (emp.matricule || '').trim().toLowerCase();
      const nomComplet = `${emp.prenom || ''} ${emp.nom || ''}`.trim().toLowerCase();
      if (mat && matsAyantCommande.has(mat)) return false;
      if (nomComplet && nomsAyantCommande.has(nomComplet)) return false;
      return true;
    });
  });

  isEmployeDejaDebloque(emp: EmployeB2B): boolean {
    const mat = (emp.matricule || '').trim().toLowerCase();
    return this.reclamations().some(r =>
      r.date === this.todayIso &&
      r.statut === 'DEBLOQUE' &&
      (r.employeId === emp.id || (!!mat && (r.matricule || '').trim().toLowerCase() === mat))
    );
  }

  nonCommandesNonDebloquesCount = computed(() => {
    return this.employesNonCommandesAujourdhui().filter(e => !this.isEmployeDejaDebloque(e)).length;
  });

  debloquerEmploye(reclamationId: string) {
    this.b2b.debloquerReclamation(reclamationId);
    this.b2b.showToast('Commande débloquée pour ce collaborateur.');
  }

  debloquerEmployeNonCommande(emp: EmployeB2B) {
    this.b2b.debloquerEmployeDirect(emp);
    this.b2b.showToast(`Commande débloquée pour ${emp.prenom} ${emp.nom}.`);
  }

  debloquerTousLesNonCommandes() {
    const cibles = this.employesNonCommandesAujourdhui().filter(e => !this.isEmployeDejaDebloque(e));
    if (cibles.length === 0) return;
    cibles.forEach(emp => this.b2b.debloquerEmployeDirect(emp));
    this.b2b.showToast(`${cibles.length} collaborateur(s) débloqué(s) pour commander aujourd'hui.`);
  }

}
