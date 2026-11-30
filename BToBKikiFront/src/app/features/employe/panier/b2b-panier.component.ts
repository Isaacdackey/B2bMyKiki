import { Component, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { B2bStateService } from '../../../b2b/shared/b2b-state.service';
import { generateRealQrMatrix } from '../../../b2b/shared/qr-generator.util';

@Component({
  selector: 'app-b2b-panier',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule],
  templateUrl: './b2b-panier.component.html',
  styleUrls: ['./b2b-panier.component.css']
})
export class B2bPanierComponent {
  b2b = inject(B2bStateService);
  router = inject(Router);

  showConfirmationModal = signal(false);
  orderPlaced = signal(false);
  isWaveProcessing = signal(false);
  wavePhone = signal<string>('+221 77 654 32 10');
  qrDataString = signal<string>('');

  private formatSenegalPhone(raw: string): string {
    let digits = (raw || '').replace(/\D/g, '');
    if (digits.startsWith('00221')) digits = digits.slice(5);
    else if (digits.startsWith('221')) digits = digits.slice(3);
    digits = digits.slice(0, 9);

    const parts: string[] = [];
    if (digits.length > 0) parts.push(digits.slice(0, 2));
    if (digits.length > 2) parts.push(digits.slice(2, 5));
    if (digits.length > 5) parts.push(digits.slice(5, 7));
    if (digits.length > 7) parts.push(digits.slice(7, 9));

    return parts.length > 0 ? `+221 ${parts.join(' ')}` : '+221 ';
  }

  onWavePhoneChange(value: string) {
    this.wavePhone.set(this.formatSenegalPhone(value));
  }

  onWavePhoneInput(event: Event) {
    const input = event.target as HTMLInputElement;
    const formatted = this.formatSenegalPhone(input.value);
    input.value = formatted;
    this.wavePhone.set(formatted);
  }

  validerCommande() {
    if (this.b2b.modeProfil() === 'SUBVENTIONNE') {
      if (!this.b2b.isFormuleComplete()) return;
    } else {
      if (this.b2b.panierAutonome().length === 0) return;
    }
    this.showConfirmationModal.set(true);
  }

  confirmerPaiementEtEnvoi() {
    if (this.b2b.modeProfil() === 'AUTONOME') {
      const tel = (this.wavePhone() || '').trim();
      if (!/^(?:\+221|00221)?[\s.-]?(?:7[05678]|3[03])(?:[\s.-]?\d){7}$/.test(tel)) {
        this.b2b.showToast('Veuillez saisir un numéro Wave sénégalais valide (ex: +221 77 123 45 67).', 'error');
        return;
      }
    }
    const matricule = this.b2b.currentEmploye().matricule;
    const site = this.b2b.siteActuel();
    const dateStr = new Date().toISOString().slice(0, 10);
    const code = `KT-${matricule}-${site.id}-${dateStr}`;
    this.qrDataString.set(code);

    const s = this.b2b.selection();
    const cmdCode = `CMD-B2B-${Date.now().toString().slice(-6)}`;
    const prixTotal = this.b2b.modeProfil() === 'AUTONOME' ? this.b2b.totalPanierAutonome() : this.b2b.formuleActuelle().prixForfait;
    const partEntreprise = this.b2b.partPriseEnChargeEntreprise();
    const partEmploye = this.b2b.resteAPayerEmploye();
    const platNomResume = this.b2b.modeProfil() === 'AUTONOME'
      ? (this.b2b.panierAutonome().map(i => `${i.plat.nom} (x${i.quantite})`).join(', ') || 'Commande Autonome')
      : (s.plat?.nom || s.entree?.nom || 'Formule Déjeuner');

    this.b2b.enregistrerCommandeSite({
      codeCommande: cmdCode,
      platNom: platNomResume,
      categorie: 'PLAT',
      montantTotal: prixTotal,
      partEntreprise,
      partEmploye,
      qrCode: code
    });

    if (this.b2b.modeProfil() === 'AUTONOME') {
      this.isWaveProcessing.set(true);
      setTimeout(() => {
        this.isWaveProcessing.set(false);
        this.orderPlaced.set(true);
      }, 1500);
    } else {
      this.orderPlaced.set(true);
    }
  }

  fermerModalSucces() {
    this.showConfirmationModal.set(false);
    this.orderPlaced.set(false);
    this.router.navigate(['/b2b/commande']);
  }

  qrMatrix = computed(() => {
    const data = this.qrDataString() || 'CMD-KIKI';
    return generateRealQrMatrix(data);
  });
}

