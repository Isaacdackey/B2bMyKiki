import { Component, ElementRef, OnDestroy, OnInit, ViewChild, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import jsQR from 'jsqr';
import { B2bStateService } from '../../../b2b/shared/b2b-state.service';
import { B2bApiService } from '../../../b2b/shared/b2b-api.service';
import { AlerteCommandeB2B, PlatB2B } from '../../../b2b/shared/b2b.models';
import { generateRealQrMatrix } from '../../../b2b/shared/qr-generator.util';

@Component({
  selector: 'app-b2b-commande',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule],
  templateUrl: './b2b-commande.component.html',
  styleUrls: ['./b2b-commande.component.css']
})
export class B2bCommandeComponent implements OnInit, OnDestroy {
  b2b = inject(B2bStateService);
  private api = inject(B2bApiService);
  alertesCommande = signal<AlerteCommandeB2B[]>([]);
  @ViewChild('empQrVideo') empQrVideoRef?: ElementRef<HTMLVideoElement>;
  empCameraActive = signal<boolean>(false);
  empCameraError = signal<string>('');
  empScanInput = signal<string>('');
  codeScanneEmploye = signal<string>('');
  private empMediaStream: MediaStream | null = null;
  private empScanRafId: number | null = null;
  private empScanCanvas: HTMLCanvasElement | null = null;

  ngOnDestroy(): void {
    this.arreterCameraEmploye();
  }

  ngOnInit(): void {
    const email = this.b2b.currentEmploye().email;
    if (email) {
      this.api.getAlertesEmploye(email).subscribe({
        next: (res) => {
          if (res.success && Array.isArray(res.data)) {
            this.alertesCommande.set(res.data.filter(a => !a.lu));
          }
        },
        error: () => {}
      });
    }
  }

  marquerAlerteLue(id: string) {
    this.alertesCommande.update(list => list.filter(a => a.id !== id));
    this.api.marquerAlerteLue(id).subscribe({ error: () => {} });
  }

  constructor() {
  }

  qrMode = signal<'MONTRER' | 'SCANNER'>('MONTRER');
  scanCantineValide = signal(false);
  flashGarnitureMessage = signal<string | null>(null);
  private flashGarnitureTimer?: ReturnType<typeof setTimeout>;
  garnituresDisponibles = ['Riz parfumé', 'Pommes sautées', 'Attiéké', 'Légumes sautés'];
  garnitureParPlat = signal<Record<string, string>>({});

  selectionnerGarniture(platId: string, garniture: string) {
    this.garnitureParPlat.update(map => ({ ...map, [platId]: garniture }));
  }

  validerScanCantine(scannedRaw?: string) {
    const cmdActuelle = this.derniereCommande() || (this.commandeDuJourActif() ? { id: this.commandeDuJourActif()!.id, qrCode: this.commandeDuJourActif()!.qrCode } : null);
    const saisie = (scannedRaw || this.empScanInput() || '').trim();
    const numCommande = cmdActuelle?.id || saisie || this.b2b.currentEmploye().matricule;

    this.codeScanneEmploye.set(numCommande);
    this.scanCantineValide.set(true);
    this.arreterCameraEmploye();

    if (cmdActuelle?.id && this.b2b.scannerParQrOuCode(cmdActuelle.id)) {
      return;
    }
    if (saisie && this.b2b.scannerParQrOuCode(saisie)) {
      return;
    }
    const emp = this.b2b.currentEmploye();
    this.b2b.scannerParQrOuCode(emp.matricule);
  }

  async demarrerCameraEmploye() {
    this.empCameraError.set('');
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.empCameraError.set('Caméra non disponible sur ce navigateur. Utilisez la validation par numéro ci-dessous.');
      return;
    }
    try {
      this.empMediaStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' }
      });
      this.empCameraActive.set(true);
      setTimeout(() => {
        const video = this.empQrVideoRef?.nativeElement;
        if (!video || !this.empMediaStream) return;
        video.srcObject = this.empMediaStream;
        video.play().catch(() => {});
        this.boucleScanVideoEmploye();
      }, 60);
    } catch {
      this.empCameraActive.set(false);
      this.empCameraError.set('Accès caméra refusé ou indisponible. Vous pouvez valider directement avec votre numéro de commande ci-dessous.');
    }
  }

  arreterCameraEmploye() {
    if (this.empScanRafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.empScanRafId);
      this.empScanRafId = null;
    }
    if (this.empMediaStream) {
      this.empMediaStream.getTracks().forEach(t => t.stop());
      this.empMediaStream = null;
    }
    this.empCameraActive.set(false);
  }

  private boucleScanVideoEmploye() {
    if (!this.empCameraActive()) return;
    const video = this.empQrVideoRef?.nativeElement;
    if (video && video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
      if (!this.empScanCanvas) {
        this.empScanCanvas = document.createElement('canvas');
      }
      this.empScanCanvas.width = video.videoWidth;
      this.empScanCanvas.height = video.videoHeight;
      const ctx = this.empScanCanvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(video, 0, 0, this.empScanCanvas.width, this.empScanCanvas.height);
        const imageData = ctx.getImageData(0, 0, this.empScanCanvas.width, this.empScanCanvas.height);
        const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'dontInvert'
        });
        if (decoded && decoded.data) {
          this.empScanInput.set(decoded.data);
          this.validerScanCantine(decoded.data);
          return;
        }
      }
    }
    this.empScanRafId = requestAnimationFrame(() => this.boucleScanVideoEmploye());
  }

  // SÉLECTION DU JOUR & DE LA SEMAINE (Semaine en cours + semaines futures uniquement)
  joursSemaine = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'] as const;
  private readonly todayIndex = (new Date().getDay() + 6) % 7; // 0 = Lundi .. 6 = Dimanche
  semaineOffset = signal<number>(0); // 0 = Semaine actuelle, > 0 = Semaines futures (jamais < 0)
  jourSelectionne = signal<'Lundi' | 'Mardi' | 'Mercredi' | 'Jeudi' | 'Vendredi' | 'Samedi' | 'Dimanche'>(
    this.joursSemaine[this.todayIndex]
  );

  private readonly datesSemaineMapSignal = computed<Record<string, string>>(() => {
    const offset = this.semaineOffset();
    const now = new Date();
    const monday = new Date(now);
    monday.setDate(now.getDate() - this.todayIndex + offset * 7);
    const moisCourts = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'];
    const map: Record<string, string> = {};
    this.joursSemaine.forEach((jour, idx) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + idx);
      map[jour] = `${String(d.getDate()).padStart(2, '0')} ${moisCourts[d.getMonth()]}`;
    });
    return map;
  });

  get datesSemaineMap(): Record<string, string> {
    return this.datesSemaineMapSignal();
  }

  plageSemaineLabel = computed<string>(() => {
    const map = this.datesSemaineMapSignal();
    return `${map['Lundi']} au ${map['Dimanche']}`;
  });

  isJourAujourdhui(jour: string): boolean {
    return this.semaineOffset() === 0 && this.joursSemaine.indexOf(jour as any) === this.todayIndex;
  }

  isJourPasse(jour: string): boolean {
    if (this.semaineOffset() > 0) return false;
    const idx = this.joursSemaine.indexOf(jour as any);
    return idx >= 0 && idx < this.todayIndex;
  }

  changerSemaine(delta: number) {
    const next = this.semaineOffset() + delta;
    if (next < 0) return; // Interdit d'aller dans les semaines passées
    this.semaineOffset.set(next);
    if (next === 0 && this.isJourPasse(this.jourSelectionne())) {
      this.jourSelectionne.set(this.joursSemaine[this.todayIndex]);
    }
    this.pageMenu.set(1);
  }

  private getDateIsoPourJour(jour: string): string {
    const idx = Math.max(0, this.joursSemaine.indexOf(jour as any));
    const now = new Date();
    const d = new Date(now);
    d.setDate(now.getDate() - this.todayIndex + idx + this.semaineOffset() * 7);
    return d.toISOString().slice(0, 10);
  }

  changerJourCommande(jour: 'Lundi' | 'Mardi' | 'Mercredi' | 'Jeudi' | 'Vendredi' | 'Samedi' | 'Dimanche') {
    if (this.isJourPasse(jour)) {
      return;
    }
    this.jourSelectionne.set(jour);
    this.pageMenu.set(1);
  }

  // Onglet de filtrage pour le mode SUBVENTIONNE (Strictement les 4 composantes de la formule)
  activeTab = signal<'ENTREE' | 'PLAT' | 'DESSERT' | 'BOISSON'>('ENTREE');

  // Filtre catalogue pour le mode AUTONOME
  filterAutonome = signal<'TOUT' | 'PLAT' | 'ENTREE' | 'DESSERT' | 'BOISSON'>('TOUT');
  termeRecherche = signal<string>('');

  // Numéro Wave pour le salarié autonome (0% de subvention)
  wavePhone = signal<string>('+221 77 654 32 10');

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

  // GESTION DU CUT-OFF & RÉCLAMATIONS (Exigence Mentor)
  isAfterCutOff = signal<boolean>(false);

  toggleSimulerApresCutOff() {
    this.isAfterCutOff.update(v => !v);
  }

  // Un salarié non conventionné / tauxSubvention = 0 commande quand il veut et autant de fois qu'il veut
  isEmployeSansSubvention = computed(() => {
    return this.b2b.modeProfil() === 'AUTONOME' || (this.b2b.currentEmploye().tauxSubvention ?? 0) <= 0;
  });

  // Vérifier si la commande est bloquée par le cut-off (dépend du type de prestation & de la convention)
  isBloqueParCutOff = computed(() => {
    const jour = this.jourSelectionne();
    if (this.isJourPasse(jour)) {
      return true;
    }
    if (this.isEmployeSansSubvention()) {
      return false;
    }
    const ent = this.b2b.currentEntreprise();
    if (ent.cutOffType === 'SANS_CUTOFF') {
      return false;
    }
    const prest = this.b2b.typesPrestationConfigurables().find(t => t.code === ent.typePrestation) as any;
    if (prest?.joursDisponibles?.length && !prest.joursDisponibles.includes(jour)) {
      return true;
    }
    if (this.b2b.isEmployeDebloqueAujourdhui(this.b2b.currentEmploye().id)) {
      return false;
    }
    if (this.isAfterCutOff()) {
      return true;
    }
    const now = new Date();
    const idxJour = Math.max(0, this.joursSemaine.indexOf(jour as any));
    const dateService = new Date(now);
    dateService.setHours(0, 0, 0, 0);
    dateService.setDate(dateService.getDate() - this.todayIndex + idxJour + this.semaineOffset() * 7);

    const joursAvant = this.b2b.resolveCutOffJoursAvant(ent);
    const [hStr, mStr] = (ent.cutOffHeure || '18:00').split(':');
    const cutH = parseInt(hStr, 10) || 18;
    const cutM = parseInt(mStr, 10) || 0;

    const dateHeureLimite = new Date(dateService);
    dateHeureLimite.setDate(dateService.getDate() - joursAvant);
    dateHeureLimite.setHours(cutH, cutM, 0, 0);

    return now.getTime() >= dateHeureLimite.getTime();
  });

  // MODAL DE RÉCLAMATION (Cut-Off Dépassé)
  showReclamationModal = signal<boolean>(false);
  motifReclamationInput = signal<string>('Réunion imprévue en clientèle ce matin, demande de déblocage pour déjeuner à la cantine.');
  reclamationEnvoyee = signal<boolean>(false);

  ouvrirModalReclamation() {
    this.reclamationEnvoyee.set(false);
    this.showReclamationModal.set(true);
  }

  fermerModalReclamation() {
    this.showReclamationModal.set(false);
  }

  envoyerReclamation() {
    const emp = this.b2b.currentEmploye();
    const session = this.b2b.currentSession();
    const employeReel = session?.nomComplet
      ? { ...emp, prenom: session.nomComplet, nom: '' }
      : emp;
    this.b2b.soumettreReclamation(employeReel, this.motifReclamationInput());
    this.reclamationEnvoyee.set(true);
    setTimeout(() => {
      this.showReclamationModal.set(false);
      this.reclamationEnvoyee.set(false);
    }, 2500);
  }

  // Plats du menu planifié pour le jour sélectionné
  menuDuJourSelectionne = computed(() => {
    const entId = this.b2b.currentEntreprise().id;
    const jour = this.jourSelectionne();
    return this.b2b.menusPlanifiesEntreprises().find(m => m.entrepriseId === entId && m.jourNom === jour) || null;
  });

  // Plats filtrés enrichis avec les quotas & stocks en temps réel
  platsFiltres = computed(() => {
    const cat = this.categorieSelectionnee();
    const query = this.termeRecherche().trim().toLowerCase();
    const menu = this.menuDuJourSelectionne();
    const jour = this.jourSelectionne();

    let listeBase: PlatB2B[] = [];

    if (menu && menu.lignes && menu.lignes.length > 0) {
      // Afficher les plats programmés par le Responsable pour ce jour précis (en excluant les plats archivés)
      listeBase = menu.lignes
        .filter(l => (l.quantitePrevue ?? 0) > 0 && !this.b2b.catalogueJour().find(p => p.id === l.platId)?.isArchive)
        .map(l => {
        const platOrigine = this.b2b.catalogueJour().find(p => p.id === l.platId);
        return {
          id: l.platId,
          nom: l.nomPlat,
          description: platOrigine?.description || 'Plat cuisiné frais du jour par la brigade Kiki.',
          categorie: l.categorie as any,
          garniture: platOrigine?.garniture,
          prixUnitaire: platOrigine?.prixUnitaire || 3000,
          image: platOrigine?.image || '/assets/images/plats/p1.jpg',
          calories: platOrigine?.calories || 500,
          disponible: l.disponible !== false
        };
      });
      const existingIds = new Set(listeBase.map(p => p.id));
      const garnituresCatalogue = this.b2b.catalogueJour().filter(
        p => !p.isArchive && p.categorie === 'GARNITURE' && !existingIds.has(p.id)
      );
      listeBase = [...listeBase, ...garnituresCatalogue];

      const nomsGarnituresPresentes = new Set(
        listeBase
          .filter(p => p.categorie === 'GARNITURE')
          .map(p => p.nom.trim().toLowerCase())
      );
      const garnituresAssociees: PlatB2B[] = [];
      for (const p of listeBase) {
        const gNom = p.garniture?.trim();
        if (gNom && !nomsGarnituresPresentes.has(gNom.toLowerCase())) {
          nomsGarnituresPresentes.add(gNom.toLowerCase());
          const ficheGarniture = this.b2b.catalogueJour().find(
            c => c.categorie === 'GARNITURE' && c.nom.trim().toLowerCase() === gNom.toLowerCase()
          );
          garnituresAssociees.push({
            id: ficheGarniture?.id || `garniture-${p.id}`,
            nom: ficheGarniture?.nom || gNom,
            description: ficheGarniture?.description || `Garniture d'accompagnement associée à ${p.nom}.`,
            categorie: 'GARNITURE',
            prixUnitaire: ficheGarniture?.prixUnitaire ?? 0,
            image: ficheGarniture?.image || this.getImageDefautGarniture(gNom),
            calories: ficheGarniture?.calories || 250,
            disponible: p.disponible !== false
          });
        }
      }
      if (garnituresAssociees.length > 0) {
        listeBase = [...listeBase, ...garnituresAssociees];
      }
    } else {
      // Fallback catalogue complet
      listeBase = [];
    }

    // Respecter les catégories autorisées par la convention de l'entreprise
    const autorisees = this.b2b.currentEntreprise()?.categoriesAutorisees;
    if (autorisees && autorisees.length > 0) {
      listeBase = listeBase.filter(p =>
        autorisees.includes(p.categorie) ||
        (p.categorie === 'GARNITURE' && autorisees.includes('PLAT'))
      );
    }

    if (cat !== 'all') {
      listeBase = listeBase.filter(p => p.categorie === cat);
    }

    if (query) {
      listeBase = listeBase.filter(p => 
        p.nom.toLowerCase().includes(query) || 
        p.description.toLowerCase().includes(query)
      );
    }

    return listeBase;
  });

  // Pagination du menu employé
  pageMenu = signal<number>(1);
  pageSizeMenu = 6;

  totalPagesMenu = computed(() => Math.max(1, Math.ceil(this.platsFiltres().length / this.pageSizeMenu)));
  pagesMenuArray = computed(() => Array.from({ length: this.totalPagesMenu() }, (_, i) => i + 1));
  platsPagines = computed(() => {
    const start = (this.pageMenu() - 1) * this.pageSizeMenu;
    return this.platsFiltres().slice(start, start + this.pageSizeMenu);
  });

  // Slides du carrousel Hero Banner MyKiki
  slides = [
    {
      id: 'slide-1',
      badge: 'COMMANDER IMMÉDIATEMENT',
      isPromo: false,
      titre: 'Pastels au Mérou & Crevettes (Lot de 12)',
      description: 'Beignets croustillants farcis au poisson noble et crevettes, servis avec une sauce tomate pimentée signature.',
      prix: 6000,
      imageUrl: 'assets/images/plats/pastels.jpg',
      boutonTexte: 'Choisir ce plat'
    },
    {
      id: 'slide-2',
      badge: 'OFFRE DU MOMENT',
      isPromo: true,
      titre: 'Dégustation Offerte au Lab',
      description: 'Dès 40 convives, profitez d\'une séance dégustation sur-mesure avec notre Chef exécutif.',
      imageUrl: 'assets/images/table-with-delicious-sweets-covered-with-pink-silk.jpg',
      boutonTexte: 'Nouvelle demande'
    },
    {
      id: 'slide-3',
      badge: 'SPÉCIALITÉ DU CHEF',
      isPromo: false,
      titre: 'Thiéboudienne Penda Mbaye Royale',
      description: 'Riz rouge mijoté au mérou frais, crevettes géantes et légumes du terroir.',
      prix: 5500,
      imageUrl: 'assets/images/plats/thieboudienne.jpg',
      boutonTexte: 'Choisir ce plat'
    }
  ];
  slideActuel = signal(0);
  valeursFumee: string[] = ['Professionnalisme', 'Convivialité', 'Loyauté', 'Fiabilité', 'Excellence', 'Savoir-faire'];

  allerAuSlide(index: number) {
    this.slideActuel.set(index);
  }

  showConfirmationModal = signal(false);
  orderPlaced = signal(false);
  isWaveProcessing = signal(false);
  qrDataString = signal<string>('');

  // Catégories inspirées de MyKiki avec libellés adaptés au mode profil
  categorieSelectionnee = signal<string>('all');

  categories = computed(() => {
    const isSub = this.b2b.modeProfil() === 'SUBVENTIONNE';
    const autorisees = this.b2b.currentEntreprise().categoriesAutorisees || [];
    const base = [
      { id: 'ENTREE', name: isSub ? '1. Entrée' : 'Entrées', icon: 'fa-cookie-bite' },
      { id: 'PLAT', name: isSub ? '2. Plat Chaud' : 'Plats Chauds', icon: 'fa-utensils' },
      { id: 'GARNITURE', name: isSub ? '3. Garniture' : 'Garnitures', icon: 'fa-bowl-rice' },
      { id: 'DESSERT', name: isSub ? '4. Dessert' : 'Desserts', icon: 'fa-cake-candles' },
      { id: 'BOISSON', name: isSub ? '5. Boisson' : 'Boissons', icon: 'fa-wine-glass-alt' }
    ];
    const filtrees = autorisees.length > 0
      ? base.filter(c => autorisees.includes(c.id) || (c.id === 'GARNITURE' && autorisees.includes('PLAT')))
      : base;
    return [{ id: 'all', name: 'Tous', icon: 'fa-globe' }, ...filtrees];
  });

  selectCategory(catId: string) {
    this.categorieSelectionnee.set(catId);
    this.pageMenu.set(1);
    if (catId === 'all') {
      this.filterAutonome.set('TOUT');
    } else {
      this.filterAutonome.set(catId as any);
      this.activeTab.set(catId as any);
    }
  }

  // DERNIÈRE COMMANDE ENREGISTRÉE & REVOIR LE QR CODE À TOUT MOMENT
  derniereCommande = signal<{
    id: string;
    date: string;
    heureRetrait: string;
    siteNom: string;
    formuleNom: string;
    entreeNom?: string;
    platNom?: string;
    dessertNom?: string;
    boissonNom?: string;
    qrCode: string;
    prixTotal: number;
    partEntreprise: number;
    partEmploye: number;
  } | null>(null);

  // Modal spécifique pour réafficher le QR Code de retrait
  showQrCodeModal = signal(false);

  ouvrirQrCodeModal() {
    const cmd = this.derniereCommande();
    if (cmd) {
      this.qrDataString.set(cmd.qrCode);
      this.showQrCodeModal.set(true);
    }
  }

  fermerQrCodeModal() {
    this.arreterCameraEmploye();
    this.showQrCodeModal.set(false);
  }

  // Génération du vrai QR Code ISO/IEC 18004 encodant le numéro de commande
  qrMatrix = computed(() => {
    const data = this.derniereCommande()?.id || this.qrDataString() || 'CMD-KIKI';
    return generateRealQrMatrix(data);
  });

  // Helper stock pour le template
  getStock(platId: string) {
    const cleanId = platId.startsWith('garniture-') ? platId.slice('garniture-'.length) : platId;
    return this.b2b.getStockInfoPlat(cleanId, this.jourSelectionne());
  }

  private getImageDefautGarniture(nom: string): string {
    const n = nom.trim().toLowerCase();
    if (n.includes('riz')) {
      return 'https://images.unsplash.com/photo-1516684732162-798a0062be99?auto=format&fit=crop&w=800&q=80';
    }
    if (n.includes('frite') || n.includes('pomme')) {
      return 'https://images.unsplash.com/photo-1576107232684-1279f3908594?auto=format&fit=crop&w=800&q=80';
    }
    if (n.includes('alloco') || n.includes('plantain')) {
      return 'https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=800&q=80';
    }
    if (n.includes('légume') || n.includes('legume')) {
      return 'https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=800&q=80';
    }
    return 'https://images.unsplash.com/photo-1516684732162-798a0062be99?auto=format&fit=crop&w=800&q=80';
  }

  // Ouvrir / fermer le tiroir latéral du panier ou scroll vers le panier
  afficherPanierMobile = signal(false);

  togglePanier() {
    this.afficherPanierMobile.update(v => !v);
    if (typeof document !== 'undefined') {
      const el = document.getElementById('b2b-cart-section');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }

  nombreArticlesPanier = computed(() => {
    if (this.b2b.modeProfil() === 'SUBVENTIONNE') {
      const s = this.b2b.selection();
      return (s.entree ? 1 : 0) + (s.plat ? 1 : 0) + (s.dessert ? 1 : 0) + (s.boisson ? 1 : 0);
    } else {
      return this.b2b.nbArticlesPanierAutonome();
    }
  });

  // Commandes enregistrées directement pour chaque jour de la semaine (avec QR Code dédié par jour)
  commandesSemaine = signal<Record<string, {
    id: string;
    dateIso: string;
    plats: PlatB2B[];
    qrCode: string;
    prixTotal: number;
    partEntreprise: number;
    partEmploye: number;
  }>>({});

  private trouverCommandeBackendPourJour(jour: string) {
    const dateIso = this.getDateIsoPourJour(jour);
    const emp = this.b2b.currentEmploye();
    const session = this.b2b.currentSession();
    const mat = (emp.matricule || session.matricule || '').trim().toLowerCase();
    const nomEmp = `${emp.prenom || ''} ${emp.nom || ''}`.trim().toLowerCase();
    const nomSession = (session.nomComplet || '').trim().toLowerCase();

    const cmd = this.b2b.listeCommandesSite().find(c => {
      if (c.date !== dateIso) return false;
      const cm = (c.matricule || '').trim().toLowerCase();
      const ce = (c.employeNom || '').trim().toLowerCase();
      if (mat && cm && cm === mat) return true;
      if (nomSession && ce && ce === nomSession) return true;
      if (nomEmp && ce && (ce === nomEmp || ce.includes(nomEmp) || nomEmp.includes(ce))) return true;
      return false;
    });
    if (!cmd) return null;

    const nomsPlats = (cmd.platNom || '').split('+').map(s => s.trim()).filter(Boolean);
    const catalogue = this.b2b.catalogueJour();
    const platsReconstitues: PlatB2B[] = nomsPlats.map((nom, idx) => {
      const found = catalogue.find(p => p.nom.trim().toLowerCase() === nom.toLowerCase());
      return found || {
        id: `cmd-plat-${cmd.id}-${idx}`,
        nom,
        description: '',
        categorie: (cmd.categorie as any) || 'PLAT',
        prixUnitaire: cmd.montantTotal || 0,
        image: '/assets/images/plats/p1.jpg'
      };
    });

    const site = this.b2b.siteActuel();
    const refCode = cmd.codeCommande || cmd.id;
    return {
      id: refCode,
      dateIso,
      plats: platsReconstitues,
      qrCode: refCode,
      prixTotal: cmd.montantTotal ?? ((cmd.partEntreprise ?? 0) + (cmd.partEmploye ?? 0)),
      partEntreprise: cmd.partEntreprise ?? 0,
      partEmploye: cmd.partEmploye ?? 0
    };
  }

  commandeDuJourActif = computed(() => {
    const jour = this.jourSelectionne();
    return this.commandesSemaine()[jour] || this.trouverCommandeBackendPourJour(jour);
  });

  aDejaCommandeJour(jour: string): boolean {
    const cmd = this.commandesSemaine()[jour] || this.trouverCommandeBackendPourJour(jour);
    return !!cmd && cmd.plats.length > 0;
  }

  ouvrirQrCodeJour() {
    const cmdJour = this.commandeDuJourActif();
    const site = this.b2b.siteActuel();
    const jour = this.jourSelectionne();
    if (cmdJour) {
      const refCode = cmdJour.id;
      this.derniereCommande.set({
        id: refCode,
        date: `${jour} ${this.datesSemaineMap[jour] || ''}`.trim(),
        heureRetrait: this.b2b.creneauLivraison(),
        siteNom: site.nom,
        formuleNom: this.b2b.modeProfil() === 'AUTONOME' ? 'À la carte' : this.b2b.formuleActuelle().nom,
        entreeNom: cmdJour.plats.find(p => p.categorie === 'ENTREE')?.nom,
        platNom: cmdJour.plats.find(p => p.categorie === 'PLAT')?.nom,
        dessertNom: cmdJour.plats.find(p => p.categorie === 'DESSERT')?.nom,
        boissonNom: cmdJour.plats.find(p => p.categorie === 'BOISSON')?.nom,
        qrCode: refCode,
        prixTotal: cmdJour.prixTotal,
        partEntreprise: cmdJour.partEntreprise,
        partEmploye: cmdJour.partEmploye
      });
      this.qrDataString.set(refCode);
      this.codeScanneEmploye.set(refCode);
      this.showQrCodeModal.set(true);
      return;
    }
    this.ouvrirQrCodeModal();
  }

  choisirOuAjouterPlat(plat: PlatB2B) {
    const jour = this.jourSelectionne();
    if (this.isJourPasse(jour)) {
      return;
    }
    if (this.isBloqueParCutOff()) {
      this.ouvrirModalReclamation();
      return;
    }
    const emp = this.b2b.currentEmploye();
    const site = this.b2b.siteActuel();
    const dateIso = this.getDateIsoPourJour(jour);
    const sansSubvention = this.isEmployeSansSubvention();

    let codeCommande = this.commandesSemaine()[jour]?.id || `CMD-${emp.matricule}-${dateIso}`;
    const cmdExistante = this.b2b.listeCommandesSite().find(c => c.codeCommande === codeCommande);
    const estDejaRetiree = !!cmdExistante && (cmdExistante.statut === 'SCANNE' || cmdExistante.statut === 'LIVRE');

    if (estDejaRetiree) {
      if (!sansSubvention) {
        // Un employé subventionné n'a droit qu'à une seule subvention par jour
        this.b2b.showToast('Vous avez déjà utilisé votre subvention et retiré votre commande pour ce jour.', 'error');
        return;
      }
      // Un employé non subventionné (taux = 0) peut commander autant de fois qu'il veut : nouvelle référence de commande
      codeCommande = `CMD-${emp.matricule}-${dateIso}-${Date.now().toString().slice(-4)}`;
    }

    const qrCode = codeCommande;

    if (!sansSubvention) {
      this.b2b.choisirPlat(plat);
    }

    const existante = estDejaRetiree ? undefined : this.commandesSemaine()[jour];
    let platsJour = existante ? [...existante.plats] : [];
    if (!sansSubvention) {
      platsJour = platsJour.filter(p => p.categorie !== plat.categorie);
      platsJour.push(plat);
    } else {
      const deja = platsJour.some(p => p.id === plat.id);
      platsJour = deja ? platsJour.filter(p => p.id !== plat.id) : [...platsJour, plat];
    }

    const prixTotal = sansSubvention
      ? platsJour.reduce((s, p) => s + (p.prixUnitaire || 0), 0)
      : this.b2b.formuleActuelle().prixForfait;
    const taux = !sansSubvention ? (emp.tauxSubvention || 0) : 0;
    const partEntreprise = Math.round((prixTotal * taux) / 100);
    const partEmploye = Math.max(0, prixTotal - partEntreprise);

    this.commandesSemaine.update(map => ({
      ...map,
      [jour]: {
        id: codeCommande,
        dateIso,
        plats: platsJour,
        qrCode,
        prixTotal,
        partEntreprise,
        partEmploye
      }
    }));

    const platNomResume = platsJour.map(p => p.nom).join(' + ') || plat.nom;
    this.derniereCommande.set({
      id: codeCommande,
      date: `${jour} ${this.datesSemaineMap[jour] || ''}`.trim(),
      heureRetrait: this.b2b.creneauLivraison(),
      siteNom: site.nom,
      formuleNom: sansSubvention ? 'À la carte' : this.b2b.formuleActuelle().nom,
      entreeNom: platsJour.find(p => p.categorie === 'ENTREE')?.nom,
      platNom: platsJour.find(p => p.categorie === 'PLAT')?.nom,
      dessertNom: platsJour.find(p => p.categorie === 'DESSERT')?.nom,
      boissonNom: platsJour.find(p => p.categorie === 'BOISSON')?.nom,
      qrCode,
      prixTotal,
      partEntreprise,
      partEmploye
    });
    this.qrDataString.set(qrCode);
    this.codeScanneEmploye.set(codeCommande);

    if (platsJour.length > 0) {
      this.b2b.enregistrerCommandeSite({
        codeCommande,
        platNom: platNomResume,
        categorie: plat.categorie,
        montantTotal: prixTotal,
        partEntreprise,
        partEmploye,
        tauxSubvention: taux,
        qrCode,
        date: dateIso
      });
    }

    if (plat.categorie === 'PLAT') {
      this.flashGarnitureMessage.set('Plat chaud enregistré ! Vous pouvez aussi choisir votre garniture.');
      if (this.flashGarnitureTimer) clearTimeout(this.flashGarnitureTimer);
      this.flashGarnitureTimer = setTimeout(() => this.flashGarnitureMessage.set(null), 4000);
    }
  }

  isPlatActiveDansMode(plat: PlatB2B): boolean {
    const cmdJour = this.commandeDuJourActif();
    if (cmdJour) {
      return cmdJour.plats.some(p => p.id === plat.id);
    }
    return false;
  }

  isPlatSelected(plat: PlatB2B): boolean {
    const s = this.b2b.selection();
    if (plat.categorie === 'ENTREE') return s.entree?.id === plat.id;
    if (plat.categorie === 'PLAT') return s.plat?.id === plat.id;
    if (plat.categorie === 'GARNITURE') return s.garniture?.id === plat.id;
    if (plat.categorie === 'DESSERT') return s.dessert?.id === plat.id;
    if (plat.categorie === 'BOISSON') return s.boisson?.id === plat.id;
    return false;
  }

  validerCommande() {
    if (this.aDejaCommandeJour(this.jourSelectionne())) {
      this.b2b.showToast('Vous avez déjà passé votre commande pour ce jour.', 'error');
      return;
    }
    if (this.isBloqueParCutOff()) {
      this.ouvrirModalReclamation();
      return;
    }
    if (this.b2b.modeProfil() === 'SUBVENTIONNE') {
      if (!this.b2b.isFormuleComplete()) return;
    } else {
      if (this.b2b.panierAutonome().length === 0) return;
    }
    this.showConfirmationModal.set(true);
  }

  confirmerPaiementEtEnvoi() {
    const estNonSub = this.b2b.modeProfil() === 'AUTONOME' || this.b2b.currentEmploye().tauxSubvention === 0;
    if (estNonSub || this.b2b.resteAPayerEmploye() > 0) {
      const tel = (this.wavePhone() || '').trim();
      if (!/^(?:\+221|00221)?[\s.-]?(?:7[05678]|3[03])(?:[\s.-]?\d){7}$/.test(tel)) {
        this.b2b.showToast('Veuillez saisir un numéro Wave sénégalais valide (ex: +221 77 123 45 67).', 'error');
        return;
      }
    }
    const s = this.b2b.selection();
    const site = this.b2b.siteActuel();
    const cmdCode = `CMD-B2B-${Date.now().toString().slice(-6)}`;
    this.qrDataString.set(cmdCode);
    this.codeScanneEmploye.set(cmdCode);
    const prixTotal = this.b2b.modeProfil() === 'AUTONOME' ? this.b2b.totalPanierAutonome() : this.b2b.formuleActuelle().prixForfait;
    const partEntreprise = this.b2b.partPriseEnChargeEntreprise();
    const partEmploye = this.b2b.resteAPayerEmploye();
    const platNomResume = this.b2b.modeProfil() === 'AUTONOME'
      ? (this.b2b.panierAutonome().map(i => `${i.plat.nom} (x${i.quantite})`).join(', ') || 'Commande Autonome')
      : (s.plat?.nom || s.entree?.nom || 'Formule Déjeuner');

    this.derniereCommande.set({
      id: cmdCode,
      date: this.jourSelectionne() + ' ' + (this.datesSemaineMap[this.jourSelectionne()] || ''),
      heureRetrait: this.b2b.creneauLivraison(),
      siteNom: site.nom,
      formuleNom: this.b2b.formuleActuelle().nom,
      entreeNom: s.entree?.nom,
      platNom: s.plat?.nom,
      dessertNom: s.dessert?.nom,
      boissonNom: s.boisson?.nom,
      qrCode: cmdCode,
      prixTotal,
      partEntreprise,
      partEmploye
    });

    this.b2b.enregistrerCommandeSite({
      codeCommande: cmdCode,
      platNom: platNomResume,
      categorie: 'PLAT',
      montantTotal: prixTotal,
      partEntreprise,
      partEmploye,
      tauxSubvention: estNonSub ? 0 : (this.b2b.currentEmploye().tauxSubvention || 0),
      qrCode: cmdCode
    });

    // Pour l'employé non subventionné (0% ou AUTONOME) : règlement obligatoire par Wave
    const estNonSubventionne = this.b2b.modeProfil() === 'AUTONOME' || this.b2b.currentEmploye().tauxSubvention === 0;

    if (estNonSubventionne || this.b2b.resteAPayerEmploye() > 0) {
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
    if (this.b2b.modeProfil() === 'AUTONOME') {
      this.b2b.viderPanierAutonome();
    } else {
      this.b2b.reinitialiserSelection();
    }
  }

  // Algorithme standard de génération de matrice QR Code 25x25 (Version 2)
  private generateQrMatrix(text: string): boolean[][] {
    const size = 25;
    const matrix: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
    
    const addFinder = (row: number, col: number) => {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          if (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4)) {
            matrix[row + r][col + c] = true;
          }
        }
      }
    };

    addFinder(0, 0);
    addFinder(0, size - 7);
    addFinder(size - 7, 0);

    for (let i = 8; i < size - 8; i++) {
      matrix[6][i] = (i % 2 === 0);
      matrix[i][6] = (i % 2 === 0);
    }

    const alignR = 18, alignC = 18;
    for (let r = -2; r <= 2; r++) {
      for (let c = -2; c <= 2; c++) {
        if (Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0)) {
          matrix[alignR + r][alignC + c] = true;
        }
      }
    }

    let hash = 0;
    for (let i = 0; i < text.length; i++) {
      hash = ((hash << 5) - hash + text.charCodeAt(i)) | 0;
    }

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const inFinder1 = r < 8 && c < 8;
        const inFinder2 = r < 8 && c >= size - 8;
        const inFinder3 = r >= size - 8 && c < 8;
        const inTiming = r === 6 || c === 6;
        const inAlign = Math.abs(r - alignR) <= 2 && Math.abs(c - alignC) <= 2;

        if (!inFinder1 && !inFinder2 && !inFinder3 && !inTiming && !inAlign) {
          const bit = (Math.sin(hash + r * 13 + c * 37) * 10000) % 1;
          matrix[r][c] = Math.abs(bit) > 0.48;
        }
      }
    }

    return matrix;
  }
}
