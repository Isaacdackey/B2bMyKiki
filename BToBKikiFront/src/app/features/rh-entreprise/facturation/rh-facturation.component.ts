import { Component, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { B2bPeriodFilterComponent, PeriodeFilterChange, PeriodeFilterType } from '../../../b2b/shared/b2b-period-filter.component';
import { B2bStateService } from '../../../b2b/shared/b2b-state.service';

@Component({
  selector: 'app-rh-facturation',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, B2bPeriodFilterComponent],
  templateUrl: './rh-facturation.component.html',
  styleUrls: ['../rh-shared.css']
})
export class RhFacturationComponent {
  b2b = inject(B2bStateService);
  constructor() {
  }

  // Utilisation de la section persistée dans le service partagé pour synchronisation avec la navbar latérale
  get activeSection() {
    return this.b2b.rhActiveSection;
  }


  private readonly todayIso = new Date().toISOString().slice(0, 10);
  selectedSiteId = signal<string>('TOUS');
  dateDebut = signal<string>(this.todayIso);
  dateFin = signal<string>(this.todayIso);

  // Période active sélectionnée via composant réutilisable
  periodeActive = signal<PeriodeFilterType>('JOUR');
  tauxSubventionError = signal<string>('');

  onPeriodeRhChange(ev: PeriodeFilterChange) {
    this.periodeActive.set(ev.periode);
    this.dateDebut.set(ev.dateDebut);
    this.dateFin.set(ev.dateFin);
  }

  onPeriodeFactureRhChange(ev: PeriodeFilterChange) {
    this.factureDateDebut.set(ev.dateDebut);
    this.factureDateFin.set(ev.dateFin);
  }

  // Répartition des statuts des commandes du site sur la période (pour les graphes RH)
  factureDateDebut = signal<string>(this.todayIso.slice(0, 8) + '01');
  factureDateFin = signal<string>(this.todayIso);

  // Modal nouvel employé & modal détails employé
  showFactureModal = signal<boolean>(false);
  isExporting = signal<boolean>(false);
  exportSuccess = signal<boolean>(false);

  // Site sélectionné
  siteActif = computed(() => {
    return this.b2b.currentEntreprise().sites.find(s => s.id === this.selectedSiteId()) || this.b2b.currentEntreprise().sites[0];
  });

  // Lignes de facturation filtrées pour l'entreprise sur la période sélectionnée
  lignesFacturationFiltrees = computed(() => {
    const debut = this.factureDateDebut();
    const fin = this.factureDateFin();
    const entId = this.b2b.currentEntreprise().id;

    return this.b2b.lignesFacturationEntreprise().filter((ligne: any) => {
      const matchEnt = !ligne.entrepriseId || !entId || ligne.entrepriseId === entId;
      const matchDate = (!debut || ligne.date >= debut) && (!fin || ligne.date <= fin);
      return matchEnt && matchDate;
    });
  });

  totalPlatsLivresMoisEnCours = computed(() => {
    return this.lignesFacturationFiltrees().reduce((acc, l) => acc + (l.nbPlatsLivres || 0), 0);
  });

  totalMontantFactureMoisEnCours = computed(() => {
    return this.lignesFacturationFiltrees().reduce((acc, l) => acc + (l.montantTotal || 0), 0);
  });

  totalMontantEntrepriseMoisEnCours = computed(() => {
    return this.lignesFacturationFiltrees().reduce((acc, l) => acc + (l.montantPartEntreprise || 0), 0);
  });

  // Employés pris en charge (taux subvention > 0)
  commandesFiltrees = computed(() => {
    const siteId = this.selectedSiteId();
    const debut = this.dateDebut();
    const fin = this.dateFin();

    return this.b2b.historiqueCommandes().filter(cmd => {
      const matchSite = siteId === 'TOUS' || cmd.siteId === siteId;
      const matchDate = (!debut || cmd.date >= debut) && (!fin || cmd.date <= fin);
      return matchSite && matchDate;
    });
  });

  // Statistiques calculées en temps réel sur la période
  totalRepasPeriode = computed(() => this.commandesFiltrees().length);
  totalMontantBrutPeriode = computed(() => this.commandesFiltrees().reduce((acc, c) => acc + c.prixTotal, 0));
  totalPriseEnChargePeriode = computed(() => this.commandesFiltrees().reduce((acc, c) => acc + c.partEntreprise, 0));
  totalResteAChargePeriode = computed(() => this.commandesFiltrees().reduce((acc, c) => acc + c.partEmploye, 0));

  definirPeriode(type: PeriodeFilterType | 'AUJOURDHUI') {
    const normalized: PeriodeFilterType = type === 'AUJOURDHUI' ? 'JOUR' : type;
    this.periodeActive.set(normalized);
    const now = new Date();
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    if (normalized === 'JOUR') {
      this.dateDebut.set(iso(now));
      this.dateFin.set(iso(now));
    } else if (normalized === 'SEMAINE') {
      const dayOfWeek = (now.getDay() + 6) % 7;
      const mon = new Date(now);
      mon.setDate(now.getDate() - dayOfWeek);
      const sun = new Date(mon);
      sun.setDate(mon.getDate() + 6);
      this.dateDebut.set(iso(mon));
      this.dateFin.set(iso(sun));
    } else if (normalized === 'MOIS') {
      const first = new Date(now.getFullYear(), now.getMonth(), 1);
      const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      this.dateDebut.set(iso(first));
      this.dateFin.set(iso(last));
    } else if (normalized === 'ANNEE') {
      this.dateDebut.set(`${now.getFullYear()}-01-01`);
      this.dateFin.set(`${now.getFullYear()}-12-31`);
    }
  }

  facturationJourSelectionne = signal<{ date: string; dateAffichee: string; nbPlatsLivres: number; montantTotal: number; montantPartEntreprise: number } | null>(null);

  detailsCommandesJourSelectionne = computed(() => {
    const jour = this.facturationJourSelectionne();
    if (!jour) return [];
    return this.b2b.historiqueCommandes()
      .filter(c => c.date === jour.date)
      .map(c => ({
        ...c,
        tauxApplique: c.tauxSubventionApplique ?? Math.round((c.partEntreprise / (c.prixTotal || 1)) * 100)
      }));
  });

  exporterExcelFacturation() {
    const lignes = this.lignesFacturationFiltrees();
    const header = 'Date;Libellé;Plats livrés;Montant Total (FCFA);Part Entreprise (FCFA);Statut';
    const rows = lignes.map(l =>
      `${l.date};"${l.dateAffichee}";${l.nbPlatsLivres};${l.montantTotal};${l.montantPartEntreprise};${l.statut}`
    );
    const csvContent = '\uFEFF' + [header, ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Facturation_Kiki_Traiteur_${this.factureDateDebut()}_au_${this.factureDateFin()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  genererFacturePDF() {
    this.isExporting.set(true);
    setTimeout(() => {
      this.isExporting.set(false);
      this.showFactureModal.set(true);
    }, 800);
  }

  exporterFactureMensuelle() {
    this.genererFacturePDF();
  }

  imprimerFacture() {
    window.print();
  }
}

