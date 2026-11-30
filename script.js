// --- SISTEMA ANTIFALLOS ---
window.addEventListener('error', function (e) {
    const ui = document.getElementById('sidebar');
    if (ui) ui.innerHTML = '<div style="color:#ff4444; padding: 20px; font-weight:bold;">ERROR: ' + e.message + '</div>';
});

document.addEventListener('DOMContentLoaded', () => {

    const container = document.getElementById('canvas-container');
    if (typeof THREE === 'undefined') return;

    const scene = new THREE.Scene();
    // Inicia en Modo Claro por defecto
    scene.fog = new THREE.FogExp2(0xf4f3ef, 0.00078);

    const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 1, 3200);
    camera.position.set(-420, 45, 230);

    // --- ALINEACIÓN ÓPTICA DEL 3D RESPECTO AL PANEL IZQUIERDO (350px) ---
    function updateCameraOffset() {
        const offset = window.innerWidth > 768 ? -175 : 0;
        camera.setViewOffset(window.innerWidth, window.innerHeight, offset, 0, window.innerWidth, window.innerHeight);
    }
    updateCameraOffset();

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);

    const controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxDistance = 1600;
    controls.minDistance = 60;
    controls.enabled = false;
    controls.target.set(0, 25, 0);

    // =========================================================================
    // ARQUITECTURA DE ESCENA CON GIRO REAL DE 180° Y MODO FUSIÓN
    // =========================================================================
    const mainGroup = new THREE.Group();
    scene.add(mainGroup);

    // flipGroup rota 180° (0 <-> Math.PI) al cambiar entre Valparaíso y Buenos Aires
    const flipGroup = new THREE.Group();
    mainGroup.add(flipGroup);

    // Cara A: Valparaíso
    const valpoSideGroup = new THREE.Group();
    const valpoThreadsGroup = new THREE.Group();
    const valpoBaseDotsGroup = new THREE.Group();
    valpoSideGroup.add(valpoThreadsGroup, valpoBaseDotsGroup);
    flipGroup.add(valpoSideGroup);

    // Cara B: Buenos Aires (montada a Math.PI en espejo; en Fusión se pliega a 0)
    const bairesSideGroup = new THREE.Group();
    bairesSideGroup.rotation.x = Math.PI;
    const bairesThreadsGroup = new THREE.Group();
    const bairesBaseDotsGroup = new THREE.Group();
    bairesSideGroup.add(bairesThreadsGroup, bairesBaseDotsGroup);
    flipGroup.add(bairesSideGroup);

    // Costura horizontal sutil en y=0 cuando se ven ambas ciudades en espejo
    const horizonSeamGroup = new THREE.Group();
    flipGroup.add(horizonSeamGroup);

    // Nodos interactivos superiores y maquetas urbanas
    const labelsGroup = new THREE.Group();
    const concretoGroup = new THREE.Group();
    const effectsGroup = new THREE.Group();
    mainGroup.add(labelsGroup, concretoGroup, effectsGroup);

    // --- ESTADO GLOBAL (MAPA ENCENDIDO AL INICIO, ESPEJO APAGADO POR DEFECTO, VELOCIDAD LENTA FIJA) ---
    let isAbstract = false;           // Mapa y calles ENCENDIDOS desde el inicio
    let isLightMode = true;           // Modo Claro por defecto
    let territoryMode = 'valpo';      // 'valpo' | 'baires' | 'fusion'
    let showOppositeSide = false;     // Apagado por defecto para mayor claridad (activable con el botón)
    let fusionSplitVisual = false;    // En Fusión: distinguir aporte por país
    const globalSpeed = 0.2;          // Velocidad lenta y pausada constante
    let isIntroPlaying = true;
    let isFlipping = false;
    let hasShownFirstHoverGuide = false;
    let introTimeline = null;
    let camIntroTween = null;
    let targetIntroTween = null;

    const activeCorners = { 1: true, 2: true, 3: true, 4: true, 5: true, 6: true };
    const frictions = { vehiculos: false, personas: false, desorientacion: false };
    let activeScenario = null;

    const hitboxes = [];
    const baseLines = [];
    const frictionRings = {};
    const frictionHitboxes = {};
    const scenarioHitboxes = {};
    const mapLabelPlanesValpo = [];
    const mapLabelPlanesBaires = [];
    let hoveredTarget = null;
    let highlightedCornerId = null;
    let highlightedBaseLine = null;

    const clock = new THREE.Clock();
    const raycaster = new THREE.Raycaster();
    raycaster.params.Line.threshold = 14;

    const mouse = new THREE.Vector2(-999, -999);
    const tooltip = document.getElementById('hover-tooltip');
    const ttBadge = document.getElementById('tt-badge');
    const ttRoute = document.getElementById('tt-route');
    const ttTitle = document.getElementById('tt-title');
    const ttMetrics = document.getElementById('tt-metrics');
    const ttData = document.getElementById('tt-data');

    const skipIntroBtn = document.getElementById('skip-intro');
    const waveGuidePopup = document.getElementById('wave-guide-popup');
    const btnCloseGuide = document.getElementById('btn-close-guide');
    const btnOpenGuide = document.getElementById('btn-open-guide');
    const vizTopBar = document.getElementById('viz-top-bar');
    const vizBottomNav = document.getElementById('viz-bottom-nav');
    const landingLinkBottom = document.getElementById('landing-link-bottom');
    const btnResetView = document.getElementById('btn-reset-view');
    const liveInsightCard = document.getElementById('live-insight-card');
    const sectionComparador = document.getElementById('section-comparador');
    const sectionRadiografia = document.getElementById('section-radiografia');
    let currentMainView = '3d';
    const fusionPrereqPopup = document.getElementById('fusion-prereq-popup');
    const btnCloseFusionPopup = document.getElementById('btn-close-fusion-popup');
    const fusionTerritoryBtn = document.querySelector('.territory-btn[data-territory="fusion"]');
    let fusionPopupTimer = null;

    function closeFusionPrereqPopup() {
        if (fusionPrereqPopup) fusionPrereqPopup.classList.remove('visible');
        if (fusionPopupTimer) {
            clearTimeout(fusionPopupTimer);
            fusionPopupTimer = null;
        }
    }

    function showFusionPrereqPopup() {
        if (!fusionPrereqPopup) return;
        fusionPrereqPopup.classList.add('visible');
        const mirrorBtnEl = document.getElementById('btn-mirror-side');
        if (mirrorBtnEl) {
            mirrorBtnEl.classList.remove('highlight-nudge');
            void mirrorBtnEl.offsetWidth;
            mirrorBtnEl.classList.add('highlight-nudge');
        }
        if (fusionPopupTimer) clearTimeout(fusionPopupTimer);
        fusionPopupTimer = setTimeout(() => {
            closeFusionPrereqPopup();
        }, 5200);
    }

    if (btnCloseFusionPopup) {
        btnCloseFusionPopup.addEventListener('click', (e) => {
            e.preventDefault();
            closeFusionPrereqPopup();
        });
    }

    // --- GESTIÓN DEL POP-UP EXPLICATIVO DE ONDAS Y ALTURAS ---
    function openWaveGuide() {
        if (!waveGuidePopup) return;
        waveGuidePopup.classList.add('visible');
    }

    function closeWaveGuide() {
        if (!waveGuidePopup) return;
        waveGuidePopup.classList.remove('visible');
    }

    if (btnCloseGuide) {
        btnCloseGuide.addEventListener('click', (e) => {
            e.preventDefault();
            closeWaveGuide();
        });
    }

    if (btnOpenGuide) {
        btnOpenGuide.addEventListener('click', (e) => {
            e.preventDefault();
            if (waveGuidePopup.classList.contains('visible')) {
                closeWaveGuide();
            } else {
                openWaveGuide();
            }
        });
    }

    // --- COORDENADAS Y COLORES DE LAS 6 ESQUINAS ---
    const cornerGeometry = {
        1: { x: 260,  z: 150,  color: 0x27a2b9, lightColor: 0x0f7d94, colorName: "Celeste" },
        2: { x: 260,  z: -150, color: 0xe5c31b, lightColor: 0xc98600, colorName: "Amarillo" },
        3: { x: 0,    z: -150, color: 0xd13a5b, lightColor: 0xb81d43, colorName: "Rosado" },
        4: { x: 0,    z: 150,  color: 0x5db930, lightColor: 0x248737, colorName: "Verde" },
        5: { x: -260, z: 150,  color: 0x1f64c6, lightColor: 0x1247ad, colorName: "Azul" },
        6: { x: -260, z: -150, color: 0xc9252c, lightColor: 0xb3141b, colorName: "Rojo" }
    };

    const cornerNodes = {};

    // =========================================================================
    // BASE DE DATOS CON LENGUAJE AMIGABLE, SIMPLE Y EXPLICATIVO
    // =========================================================================
    const DATASETS = {
        valpo: {
            subtitle: "Plaza Sotomayor • Valparaíso",
            leyendaTitle: "PLAZA SOTOMAYOR · VALPARAÍSO",
            leyendaDesc: "12.299 personas contadas • Pasa el cursor sobre las ondas.",
            cornersTitle: "Las 6 Esquinas",
            scenariosTitle: "Recorridos más Comunes",
            frictionsTitle: "Dificultades al Caminar",
            mapTitle: "Mapa de Plaza Sotomayor (Valparaíso)",
            mapRoute: "Observación en terreno",
            mapMetricLeftVal: "12.299 personas",
            mapMetricLeftLbl: "Contadas en las 6 esquinas",
            mapMetricRightVal: "Hasta un 56%",
            mapMetricRightLbl: "Cruza fuera del paso de cebra",
            mapDesc: "Las líneas del suelo muestran los edificios reales, las calles Prat, Cochrane y Blanco, y el Monumento central. Así puedes ver cómo las ondas pasan por encima de las calles cuando la gente corta camino.",
            corners: {
                1: {
                    btnLabel: "1. Calle Blanco (Paraderos)",
                    spriteText: "1. CALLE BLANCO",
                    fullName: "Esquina 1: Calle Blanco (Paraderos)",
                    shortLabel: "Calle Blanco",
                    minutosObs: 100,
                    peatonesTotal: 2650,
                    peatonesMin: 26.5,
                    box1Val: "7% se detiene",
                    box1Lbl: "A esperar micro o el semáforo",
                    box2Val: "19% cruza por la calle",
                    box2Lbl: "Fuera del paso de cebra",
                    cruceInformalPct: 19,
                    data: "Es la esquina por donde pasa más gente de toda la plaza (unas 27 personas por minuto). Por eso desde este punto celeste nace la mayor cantidad de ondas rumbo al Metro y a los bancos."
                },
                2: {
                    btnLabel: "2. Salida Metro Puerto",
                    spriteText: "2. METRO PUERTO",
                    fullName: "Esquina 2: Salida Metro Puerto",
                    shortLabel: "Metro Puerto",
                    minutosObs: 89,
                    peatonesTotal: 2350,
                    peatonesMin: 26.4,
                    box1Val: "9% se detiene",
                    box1Lbl: "Frente a locales de comida",
                    box2Val: "27% cruza por la calle",
                    box2Lbl: "Fuera del paso de cebra",
                    cruceInformalPct: 27,
                    data: "Recibe grandes grupos de personas cada vez que llega un tren a Estación Puerto. Sus ondas amarillas suben alto cuando cruzan toda la plaza hacia el sector de oficinas."
                },
                3: {
                    btnLabel: "3. Cochrane Norte (Locales)",
                    spriteText: "3. COCHRANE NORTE",
                    fullName: "Esquina 3: Cochrane Norte (Locales)",
                    shortLabel: "Cochrane Norte",
                    minutosObs: 90,
                    peatonesTotal: 1953,
                    peatonesMin: 21.7,
                    box1Val: "11% se detiene",
                    box1Lbl: "Hasta 19 personas esperando bus",
                    box2Val: "43% cruza por la calle",
                    box2Lbl: "Fuera del paso de cebra",
                    cruceInformalPct: 43,
                    data: "Es la esquina donde más gente frena su caminata en Valparaíso: la vereda es angosta y se juntan filas esperando micro justo afuera de los negocios."
                },
                4: {
                    btnLabel: "4. Cochrane Sur (Cruce)",
                    spriteText: "4. COCHRANE SUR",
                    fullName: "Esquina 4: Cochrane Sur (Cruce)",
                    shortLabel: "Cochrane Sur",
                    minutosObs: 90,
                    peatonesTotal: 1800,
                    peatonesMin: 20.0,
                    box1Val: "9% se detiene",
                    box1Lbl: "En el paradero hacia el puerto",
                    box2Val: "56% cruza por la calle",
                    box2Lbl: "Más de la mitad sin paso de cebra",
                    cruceInformalPct: 56,
                    data: "Aquí más de la mitad de las personas atraviesa a mitad de calle entre los autos para alcanzar la micro o ahorrar tiempo."
                },
                5: {
                    btnLabel: "5. Calle Prat (Bancos)",
                    spriteText: "5. CALLE PRAT",
                    fullName: "Esquina 5: Calle Prat (Bancos)",
                    shortLabel: "Calle Prat",
                    minutosObs: 80,
                    peatonesTotal: 1872,
                    peatonesMin: 23.4,
                    box1Val: "Solo 5% se detiene",
                    box1Lbl: "Casi todos pasan rápido",
                    box2Val: "44% cruza por la calle",
                    box2Lbl: "Fuera del paso de cebra",
                    cruceInformalPct: 44,
                    data: "Zona de bancos y trámites. Casi nadie se queda parado: la gente camina directo y apurada hacia los paraderos o el Metro."
                },
                6: {
                    btnLabel: "6. Edificio Armada",
                    spriteText: "6. EDIFICIO ARMADA",
                    fullName: "Esquina 6: Edificio de la Armada",
                    shortLabel: "Edificio Armada",
                    minutosObs: 90,
                    peatonesTotal: 1674,
                    peatonesMin: 18.6,
                    box1Val: "Solo 5% se detiene",
                    box1Lbl: "Pausa breve en zonas de sombra",
                    box2Val: "49% cruza en diagonal",
                    box2Lbl: "Atraviesa directo la explanada",
                    cruceInformalPct: 49,
                    data: "Entrada desde el Barrio Puerto frente a la Armada. Como la explanada es muy abierta, casi la mitad corta camino en diagonal hacia el centro."
                }
            },
            scenarios: {
                intermodal: {
                    btnLabel: "De la Micro al Metro",
                    corners: [1, 2],
                    x: 260, z: 0,
                    badge: "RECORRIDO MÁS COMÚN",
                    name: "Cambio entre Micro y Metro Puerto",
                    peatonesCombinados: "5.000 personas",
                    flujoCombinado: "53 por minuto",
                    data: "Une Calle Blanco con la salida del Metro Puerto. Las ondas van juntas, ordenadas y a baja altura porque es un tramo corto y muy transitado por quienes hacen combinación.",
                    color: '#0f7d94'
                },
                laboral: {
                    btnLabel: "Paso Rápido por Bancos",
                    corners: [4, 5],
                    x: -130, z: 150,
                    badge: "RECORRIDO RÁPIDO",
                    name: "Caminata Apurada: Bancos a Paraderos",
                    peatonesCombinados: "3.672 personas",
                    flujoCombinado: "43 por minuto",
                    data: "Conecta los bancos de Calle Prat con los paraderos de Cochrane Sur. Las ondas avanzan más rápido y dan pequeños saltos al medio porque la gente esquiva autos al cruzar.",
                    color: '#248737'
                },
                paseo: {
                    btnLabel: "Paseo hacia el Monumento",
                    corners: [3, 6],
                    x: -130, z: -150,
                    badge: "RECORRIDO DE PASEO",
                    name: "Paseo entre Locales y el Monumento",
                    peatonesCombinados: "3.627 personas",
                    flujoCombinado: "40 por minuto",
                    data: "Va desde los locales de Cochrane Norte hasta la explanada del Monumento y la Armada. Aquí las ondas son más altas, anchas y lentas porque la gente pasea o mira alrededor.",
                    color: '#b81d43'
                }
            },
            frictions: {
                vehiculos: {
                    btnLabel: "Tráfico de Autos y Buses",
                    x: -260, z: 0, r: 165,
                    badge: "DIFICULTAD ROJA • TRÁFICO",
                    name: "Tráfico de Autos, Colectivos y Micros",
                    statsTag: "Qué significa esta forma",
                    metricsHtml: `
                        <div class="tt-metric-box">
                            <span class="tt-metric-val" style="color:#e02424">16 autos por min</span>
                            <span class="tt-metric-lbl">Pasan seguido en las esquinas</span>
                        </div>
                        <div class="tt-metric-box">
                            <span class="tt-metric-val">1 de cada 4 personas</span>
                            <span class="tt-metric-lbl">Lo señala como el mayor peligro</span>
                        </div>
                    `,
                    data: "¿Por qué cambia la onda? En la zona roja las ondas suben en pulsos suaves para representar los frenazos y el apuro al esquivar vehículos.",
                    hex: '#ff4444'
                },
                personas: {
                    btnLabel: "Aglomeración de Personas",
                    x: 130, z: -150, r: 145,
                    badge: "DIFICULTAD AMARILLA • GENTE",
                    name: "Veredas Angostas y Llenas de Gente",
                    statsTag: "Qué significa esta forma",
                    metricsHtml: `
                        <div class="tt-metric-box">
                            <span class="tt-metric-val" style="color:#d98200">Hasta 19 personas</span>
                            <span class="tt-metric-lbl">Esperando micro en la misma esquina</span>
                        </div>
                        <div class="tt-metric-box">
                            <span class="tt-metric-val">11% se frena</span>
                            <span class="tt-metric-lbl">En la vereda de calle Cochrane</span>
                        </div>
                    `,
                    data: "¿Por qué cambia la onda? En el círculo amarillo las ondas bajan suavemente hacia el suelo y ondulan lento, mostrando dónde el gentío frena el paso.",
                    hex: '#ffaa00'
                },
                desorientacion: {
                    btnLabel: "Falta de Señalización",
                    x: -30, z: 50, r: 155,
                    badge: "DIFICULTAD MORADA • CRUCES",
                    name: "Cruces Poco Claros y Desorientación",
                    statsTag: "Qué significa esta forma",
                    metricsHtml: `
                        <div class="tt-metric-box">
                            <span class="tt-metric-val" style="color:#8e44ad">Hasta un 56%</span>
                            <span class="tt-metric-lbl">Cruza por fuera del paso de cebra</span>
                        </div>
                        <div class="tt-metric-box">
                            <span class="tt-metric-val">17% de encuestados</span>
                            <span class="tt-metric-lbl">Dice que faltan señales claras</span>
                        </div>
                    `,
                    data: "¿Por qué cambia la onda? En el círculo morado las ondas se curvan suavemente hacia los lados, mostrando cómo la gente rodea o cruza fuera de eje.",
                    hex: '#9b59b6'
                }
            }
        },

        baires: {
            subtitle: "Plaza de Mayo • Buenos Aires",
            leyendaTitle: "PLAZA DE MAYO · BUENOS AIRES",
            leyendaDesc: "3.639 personas contadas • Pasa el cursor sobre las ondas.",
            cornersTitle: "Las 6 Esquinas",
            scenariosTitle: "Recorridos más Comunes",
            frictionsTitle: "Dificultades al Caminar",
            mapTitle: "Mapa de Plaza de Mayo (Buenos Aires)",
            mapRoute: "Observación del 19 al 21 de nov",
            mapMetricLeftVal: "3.639 personas",
            mapMetricLeftLbl: "Contadas en las 6 esquinas",
            mapMetricRightVal: "85% cómodo",
            mapMetricRightLbl: "Se siente seguro al caminarla",
            mapDesc: "Muestra la explanada real de Plaza de Mayo: la Pirámide al centro con sus caminos en estrella, Casa Rosada a la derecha, el Cabildo y Av. de Mayo a la izquierda, más Diagonal Norte y Sur.",
            corners: {
                1: {
                    btnLabel: "1. Calle Balcarce (Casa Rosada)",
                    spriteText: "1. CALLE BALCARCE",
                    fullName: "Esquina 1: Calle Balcarce (Casa Rosada)",
                    shortLabel: "Calle Balcarce",
                    minutosObs: 40,
                    peatonesTotal: 625,
                    peatonesMin: 15.6,
                    box1Val: "8% se detiene",
                    box1Lbl: "Pausa breve junto al semáforo",
                    box2Val: "16% cruza por la calle",
                    box2Lbl: "Es la esquina más ordenada",
                    cruceInformalPct: 16,
                    data: "Costado sur de la Casa Rosada hacia Av. Hipólito Yrigoyen. Tiene un flujo constante de trabajadores y visitantes, con la menor cantidad de cruces fuera de lugar."
                },
                2: {
                    btnLabel: "2. Banco Nación (Paraderos)",
                    spriteText: "2. BANCO NACIÓN",
                    fullName: "Esquina 2: Banco Nación (Av. Rivadavia)",
                    shortLabel: "Banco Nación",
                    minutosObs: 40,
                    peatonesTotal: 598,
                    peatonesMin: 15.0,
                    box1Val: "23% se detiene",
                    box1Lbl: "Esperando semáforo o colectivo",
                    box2Val: "17% cruza por la calle",
                    box2Lbl: "Fuera de la senda peatonal",
                    cruceInformalPct: 17,
                    data: "Frente al gran edificio del Banco Nación y paradas de buses. Casi 1 de cada 4 personas frena aquí esperando cruzar la ancha avenida Rivadavia."
                },
                3: {
                    btnLabel: "3. Calle Reconquista (Oficinas)",
                    spriteText: "3. RECONQUISTA",
                    fullName: "Esquina 3: Calle Reconquista y Rivadavia",
                    shortLabel: "Reconquista",
                    minutosObs: 40,
                    peatonesTotal: 1235,
                    peatonesMin: 30.9,
                    box1Val: "13% se detiene",
                    box1Lbl: "Hasta 10 personas esperando bus",
                    box2Val: "20% cruza por la calle",
                    box2Lbl: "Fuera de la senda peatonal",
                    cruceInformalPct: 20,
                    data: "¡Es la esquina con más gente por minuto de todo el proyecto (31 personas por minuto)! Por eso ves salir tantas ondas rosadas desde este punto de oficinas y paraderos."
                },
                4: {
                    btnLabel: "4. Calle Defensa (Sur)",
                    spriteText: "4. CALLE DEFENSA",
                    fullName: "Esquina 4: Calle Defensa (Borde Sur)",
                    shortLabel: "Calle Defensa",
                    minutosObs: 30,
                    peatonesTotal: 389,
                    peatonesMin: 13.0,
                    box1Val: "Hasta 14 esperando",
                    box1Lbl: "En las paradas de colectivo",
                    box2Val: "23% cruza por la calle",
                    box2Lbl: "Fuera de la senda peatonal",
                    cruceInformalPct: 23,
                    data: "Conecta la plaza hacia el barrio de San Telmo y los ministerios del sur, juntando bastantes personas en sus paradas de buses."
                },
                5: {
                    btnLabel: "5. Calle Bolívar (Cabildo)",
                    spriteText: "5. CALLE BOLÍVAR",
                    fullName: "Esquina 5: Bolívar Sur (Junto al Cabildo)",
                    shortLabel: "Bolívar Sur",
                    minutosObs: 30,
                    peatonesTotal: 505,
                    peatonesMin: 16.8,
                    box1Val: "17 autos por min",
                    box1Lbl: "Es la esquina con más tráfico",
                    box2Val: "24% cruza por la calle",
                    box2Lbl: "Donde más cortan camino en Bs. As.",
                    cruceInformalPct: 24,
                    data: "Encuentro de calle Bolívar con Diagonal Sur al lado del Cabildo. Concentra la mayor cantidad de vehículos y de personas que cruzan apuradas."
                },
                6: {
                    btnLabel: "6. Catedral y Salida Subte",
                    spriteText: "6. CATEDRAL Y SUBTE",
                    fullName: "Esquina 6: Catedral y Salida de Subte",
                    shortLabel: "Catedral y Subte",
                    minutosObs: 30,
                    peatonesTotal: 287,
                    peatonesMin: 9.6,
                    box1Val: "26% se detiene",
                    box1Lbl: "Récord de pausa por turismo",
                    box2Val: "18% cruza por la calle",
                    box2Lbl: "Fuera de la senda peatonal",
                    cruceInformalPct: 18,
                    data: "Frente a la Catedral y las salidas del metro subterráneo (Subte). Más de un cuarto de las personas se queda detenida sacando fotos o en grupos con guía."
                }
            },
            scenarios: {
                intermodal: {
                    btnLabel: "Cruce de Oficinas y Paraderos",
                    corners: [3, 4],
                    x: 0, z: 0,
                    badge: "RECORRIDO MÁS COMÚN",
                    name: "Cruce Central: Reconquista a Defensa",
                    peatonesCombinados: "1.624 personas",
                    flujoCombinado: "44 por minuto",
                    data: "Atraviesa el centro de Plaza de Mayo de norte a sur uniendo las oficinas de Reconquista con los paraderos de ambos lados. Sus ondas son continuas y ordenadas.",
                    color: '#b81d43'
                },
                laboral: {
                    btnLabel: "Del Cabildo al Banco Nación",
                    corners: [2, 5],
                    x: 0, z: 0,
                    badge: "RECORRIDO LARGO",
                    name: "Cruce en Diagonal: Cabildo a Banco Nación",
                    peatonesCombinados: "1.103 personas",
                    flujoCombinado: "32 por minuto",
                    data: "Cruza toda la plaza de extremo a extremo pasando junto a la Pirámide. Como une dos esquinas lejanas, los arcos de las ondas se elevan alto en el aire.",
                    color: '#1247ad'
                },
                paseo: {
                    btnLabel: "Paseo: Catedral a Casa Rosada",
                    corners: [1, 6],
                    x: 20, z: 0,
                    badge: "RECORRIDO TURÍSTICO",
                    name: "Paseo Histórico: Catedral a Casa Rosada",
                    peatonesCombinados: "912 personas",
                    flujoCombinado: "25 por minuto",
                    data: "Camino lento y curvo que hacen turistas y paseantes desde la Catedral hasta la Casa Rosada, deteniéndose en el centro a sacar fotos.",
                    color: '#c98600'
                }
            },
            frictions: {
                vehiculos: {
                    btnLabel: "Tráfico de Autos y Buses",
                    x: -170, z: 90, r: 175,
                    badge: "DIFICULTAD ROJA • TRÁFICO",
                    name: "Avenidas Anchas con Autos y Colectivos",
                    statsTag: "Qué significa esta forma",
                    metricsHtml: `
                        <div class="tt-metric-box">
                            <span class="tt-metric-val" style="color:#e02424">17 autos por min</span>
                            <span class="tt-metric-lbl">En el cruce de calle Bolívar</span>
                        </div>
                        <div class="tt-metric-box">
                            <span class="tt-metric-val">28% de encuestados</span>
                            <span class="tt-metric-lbl">Menciona los cruces o el tráfico</span>
                        </div>
                    `,
                    data: "¿Por qué cambia la onda? En la zona roja las ondas se elevan en pulsos suaves para mostrar el apuro al cruzar avenidas anchas antes del semáforo.",
                    hex: '#ff4444'
                },
                personas: {
                    btnLabel: "Aglomeración de Personas",
                    x: -80, z: -130, r: 160,
                    badge: "DIFICULTAD AMARILLA • GENTE",
                    name: "Grupos de Turistas y Filas de Espera",
                    statsTag: "Qué significa esta forma",
                    metricsHtml: `
                        <div class="tt-metric-box">
                            <span class="tt-metric-val" style="color:#d98200">26% se detiene</span>
                            <span class="tt-metric-lbl">Frente a la Catedral y Subte</span>
                        </div>
                        <div class="tt-metric-box">
                            <span class="tt-metric-val">18% de encuestados</span>
                            <span class="tt-metric-lbl">Menciona grupos en las veredas</span>
                        </div>
                    `,
                    data: "¿Por qué cambia la onda? En el círculo amarillo las ondas bajan suavemente y ondulan lento, mostrando dónde los grupos de turistas frenan el paso.",
                    hex: '#ffaa00'
                },
                desorientacion: {
                    btnLabel: "Falta de Espacio y Rejas",
                    x: 195, z: 0, r: 170,
                    badge: "DIFICULTAD MORADA • ESPACIO",
                    name: "Rejas frente a Casa Rosada y Desvíos",
                    statsTag: "Qué significa esta forma",
                    metricsHtml: `
                        <div class="tt-metric-box">
                            <span class="tt-metric-val" style="color:#8e44ad">1 de cada 3 marcas</span>
                            <span class="tt-metric-lbl">Señala falta de espacio al caminar</span>
                        </div>
                        <div class="tt-metric-box">
                            <span class="tt-metric-val">Sector Oriente</span>
                            <span class="tt-metric-lbl">Vallado frente a Casa Rosada</span>
                        </div>
                    `,
                    data: "¿Por qué cambia la onda? En el círculo morado las ondas se desvían en una curva suave porque las rejas de seguridad obligan a rodear el sector.",
                    hex: '#9b59b6'
                }
            }
        },

        fusion: {
            subtitle: "Suma Chile + Argentina • 15.938 personas",
            leyendaTitle: "FUSIÓN · CHILE + ARGENTINA",
            leyendaDesc: "15.938 personas sumadas • Compara ambas plazas en el menú.",
            cornersTitle: "Esquinas Sumadas",
            scenariosTitle: "Qué Tienen en Común",
            frictionsTitle: "Diferencias entre Ciudades",
            mapTitle: "Mapas Superpuestos: Valparaíso y Buenos Aires",
            mapRoute: "15.938 personas en 778 min",
            mapMetricLeftVal: "15.938 personas",
            mapMetricLeftLbl: "12.299 en Valpo + 3.639 en Bs. As.",
            mapMetricRightVal: "136 encuestas",
            mapMetricRightLbl: "96 en Chile y 40 en Argentina",
            mapDesc: "Superpone Plaza Sotomayor (líneas oscuras) con Plaza de Mayo (líneas turquesa), permitiendo comparar la escala y los accesos de ambas ciudades.",
            corners: {
                1: {
                    btnLabel: "1. Blanco + Balcarce",
                    spriteText: "1. BLANCO + BALCARCE",
                    fullName: "Esquina 1 Sumada: Blanco y Balcarce",
                    shortLabel: "Blanco + Balcarce",
                    minutosObs: 140,
                    peatonesTotal: 3275,
                    peatonesMin: 23.4,
                    data: "En ambas ciudades esta esquina sur-oriente es la más ordenada al cruzar: casi todos respetan el semáforo (solo 16% a 19% cruza por fuera)."
                },
                2: {
                    btnLabel: "2. Metro Puerto + Banco Nación",
                    spriteText: "2. PUERTO + B. NACIÓN",
                    fullName: "Esquina 2 Sumada: Metro Puerto y Banco Nación",
                    shortLabel: "Puerto + Banco Nación",
                    minutosObs: 129,
                    peatonesTotal: 2948,
                    peatonesMin: 22.9,
                    data: "Ambas reciben grandes olas de pasajeros, pero en Buenos Aires se detiene más del doble de gente (23% frente a 9%) esperando buses y semáforos largos."
                },
                3: {
                    btnLabel: "3. Cochrane N. + Reconquista",
                    spriteText: "3. COCHRANE + RECONQ.",
                    fullName: "Esquina 3 Sumada: Cochrane N. y Reconquista",
                    shortLabel: "Cochrane + Reconquista",
                    minutosObs: 130,
                    peatonesTotal: 3188,
                    peatonesMin: 24.5,
                    data: "Gran hallazgo: aunque en Buenos Aires se midió menos tiempo, Reconquista alcanza 31 personas por minuto, superando en ritmo a todas las esquinas de Valparaíso."
                },
                4: {
                    btnLabel: "4. Cochrane S. + Defensa",
                    spriteText: "4. COCHRANE S. + DEFENSA",
                    fullName: "Esquina 4 Sumada: Cochrane Sur y Defensa",
                    shortLabel: "Cochrane S. + Defensa",
                    minutosObs: 120,
                    peatonesTotal: 2189,
                    peatonesMin: 18.2,
                    data: "Ambas tienen paraderos llenos (13 a 14 personas esperando), pero en Valparaíso la gente se arriesga el doble cruzando a mitad de calle (56% frente a 23%)."
                },
                5: {
                    btnLabel: "5. Calle Prat + Bolívar",
                    spriteText: "5. PRAT + BOLÍVAR",
                    fullName: "Esquina 5 Sumada: Calle Prat y Bolívar Sur",
                    shortLabel: "Prat + Bolívar",
                    minutosObs: 110,
                    peatonesTotal: 2377,
                    peatonesMin: 21.6,
                    data: "En ambos países esta esquina concentra paso rápido hacia oficinas y edificios públicos, conviviendo con alto tráfico de autos."
                },
                6: {
                    btnLabel: "6. Armada + Catedral",
                    spriteText: "6. ARMADA + CATEDRAL",
                    fullName: "Esquina 6 Sumada: Armada y Catedral",
                    shortLabel: "Armada + Catedral",
                    minutosObs: 120,
                    peatonesTotal: 1961,
                    peatonesMin: 16.3,
                    data: "Frente a dos edificios históricos ocurre lo opuesto: frente a la Armada casi nadie para (5%), mientras frente a la Catedral el 26% se queda detenido."
                }
            },
            scenarios: {
                intermodal: {
                    btnLabel: "Salidas de Metro y Paraderos",
                    corners: [1, 2, 3],
                    x: 130, z: -50,
                    badge: "PUNTO EN COMÚN 1",
                    name: "El Transporte Público Mueve Ambas Plazas",
                    peatonesCombinados: "9.411 personas",
                    flujoCombinado: "Mayor volumen del estudio",
                    subLeftLabel: "En Valparaíso",
                    subLeftVal: "6.953 personas (Metro y micros)",
                    subRightLabel: "En Buenos Aires",
                    subRightVal: "2.458 personas (Subte y buses)",
                    data: "En las dos ciudades, las esquinas con estaciones de tren subterráneo y paradas de buses son el motor que lanza más ondas hacia el resto de la plaza.",
                    color: '#0f7d94'
                },
                laboral: {
                    btnLabel: "Caminata Rápida de Trámites",
                    corners: [3, 4, 5],
                    x: -90, z: 60,
                    badge: "PUNTO EN COMÚN 2",
                    name: "Paso Directo por Bancos y Oficinas",
                    peatonesCombinados: "7.754 personas",
                    flujoCombinado: "Casi sin detenciones",
                    subLeftLabel: "En Valparaíso",
                    subLeftVal: "Calle Prat y Cochrane (5% a 9% para)",
                    subRightLabel: "En Buenos Aires",
                    subRightVal: "Reconquista y Defensa (flujo rápido)",
                    data: "En los bordes de oficinas y bancos de ambos países la gente camina sola, rápido y buscando la línea más corta para no perder tiempo.",
                    color: '#248737'
                },
                paseo: {
                    btnLabel: "Paseo Lento en el Centro",
                    corners: [1, 6],
                    x: 0, z: 0,
                    badge: "PUNTO EN COMÚN 3",
                    name: "El Monumento Central como Lugar de Pausa",
                    peatonesCombinados: "5.236 personas",
                    flujoCombinado: "Arcos amplios y lentos",
                    subLeftLabel: "En Valparaíso",
                    subLeftVal: "Monumento a los Héroes de Iquique",
                    subRightLabel: "En Buenos Aires",
                    subRightVal: "Pirámide de Mayo y Catedral (26% para)",
                    data: "Mientras por las veredas de afuera todos corren, el centro de ambas plazas funciona como un espacio tranquilo para descansar, mirar o tomar fotos.",
                    color: '#b81d43'
                }
            },
            frictions: {
                vehiculos: {
                    btnLabel: "Cruzar fuera del paso (56% vs 24%)",
                    x: 0, z: 115, r: 195,
                    badge: "DIFERENCIA CLAVE 1 • CRUCES",
                    name: "En Valparaíso se Cruza el Doble Fuera del Paso",
                    statsTag: "Comparación de riesgo en calle",
                    metricsHtml: `
                        <div class="tt-metric-box">
                            <span class="tt-city-tag">Valparaíso</span>
                            <span class="tt-metric-val" style="color:#e02424">Hasta 56%</span>
                            <span class="tt-metric-lbl">Cruza por fuera del paso de cebra</span>
                        </div>
                        <div class="tt-metric-box">
                            <span class="tt-city-tag">Buenos Aires</span>
                            <span class="tt-metric-val" style="color:#0f7d94">Máximo 24%</span>
                            <span class="tt-metric-lbl">Cruza fuera de la senda peatonal</span>
                        </div>
                    `,
                    data: "En Plaza Sotomayor más de la mitad corta camino entre los autos (ondas con pulsos más marcados), mientras en Plaza de Mayo los cruces están mejor contenidos.",
                    hex: '#ff4444'
                },
                personas: {
                    btnLabel: "Dónde se frena la gente",
                    x: 135, z: -45, r: 185,
                    badge: "DIFERENCIA CLAVE 2 • TAPONES",
                    name: "Paraderos Estrechos vs. Rejas y Turistas",
                    statsTag: "Qué detiene el paso en cada ciudad",
                    metricsHtml: `
                        <div class="tt-metric-box">
                            <span class="tt-city-tag">Valparaíso</span>
                            <span class="tt-metric-val" style="color:#d98200">Paraderos</span>
                            <span class="tt-metric-lbl">Hasta 19 esperando en vereda angosta</span>
                        </div>
                        <div class="tt-metric-box">
                            <span class="tt-city-tag">Buenos Aires</span>
                            <span class="tt-metric-val" style="color:#d98200">Rejas y Grupos</span>
                            <span class="tt-metric-lbl">Vallado de Casa Rosada y tours</span>
                        </div>
                    `,
                    data: "En Valparaíso los tapones nacen del choque entre el Metro y las filas de micro; en Buenos Aires ocurren frente a las vallas de seguridad y grupos turísticos.",
                    hex: '#ffaa00'
                },
                desorientacion: {
                    btnLabel: "Comodidad al caminar (47% vs 85%)",
                    x: 0, z: 0, r: 205,
                    badge: "DIFERENCIA CLAVE 3 • ENCUESTAS",
                    name: "Experiencia Mucho Más Cómoda en Plaza de Mayo",
                    statsTag: "Resultado de 136 personas encuestadas",
                    metricsHtml: `
                        <div class="tt-metric-box">
                            <span class="tt-city-tag">Valparaíso (96 encuestas)</span>
                            <span class="tt-metric-val" style="color:#8e44ad">47% cómodo</span>
                            <span class="tt-metric-lbl">Nota de seguridad: 3,0 de 5</span>
                        </div>
                        <div class="tt-metric-box">
                            <span class="tt-city-tag">Buenos Aires (40 encuestas)</span>
                            <span class="tt-metric-val" style="color:#248737">85% cómodo</span>
                            <span class="tt-metric-lbl">Nota de seguridad: 3,7 de 5</span>
                        </div>
                    `,
                    data: "Pese a que en ambas plazas pasan unos 16 a 17 autos por minuto, la gran explanada continua de Plaza de Mayo hace que caminar se sienta mucho más seguro.",
                    hex: '#9b59b6'
                }
            }
        }
    };

    function formatNumber(n) {
        return Number(n).toLocaleString('es-CL');
    }

    function getCornerActiveColor(id) {
        const g = cornerGeometry[id];
        return isLightMode ? g.lightColor : g.color;
    }

    function getCornerActiveHex(id) {
        const col = getCornerActiveColor(id);
        return '#' + col.toString(16).padStart(6, '0');
    }

    // =========================================================================
    // CUADROS FLOTANTES CLAROS Y AMIGABLES PARA CUALQUIER USUARIO
    // =========================================================================
    function maybeTriggerFirstHoverGuide() {
        if (!hasShownFirstHoverGuide && !isIntroPlaying && controls.enabled) {
            hasShownFirstHoverGuide = true;
            openWaveGuide();
        }
    }

    function renderCornerTooltip(cornerId, mode = 'wave', targetCornerId = null, forcedCity = null) {
        const g = cornerGeometry[cornerId];
        if (!g) return;
        const hex = getCornerActiveHex(cornerId);

        maybeTriggerFirstHoverGuide();

        if (territoryMode === 'fusion') {
            const cf = DATASETS.fusion.corners[cornerId];
            const cv = DATASETS.valpo.corners[cornerId];
            const cb = DATASETS.baires.corners[cornerId];

            ttBadge.innerText = `SUMA DE AMBAS CIUDADES • ${g.colorName.toUpperCase()}`;
            ttBadge.style.background = hex;
            ttBadge.style.color = (!isLightMode && Number(cornerId) === 2) ? '#111' : '#fff';

            if (mode === 'wave' && targetCornerId && DATASETS.fusion.corners[targetCornerId] && String(targetCornerId) !== String(cornerId)) {
                ttRoute.innerText = `Hacia ${DATASETS.fusion.corners[targetCornerId].shortLabel}`;
            } else {
                ttRoute.innerText = `${cf.minutosObs} min observados`;
            }

            ttTitle.innerText = cf.fullName;
            ttMetrics.innerHTML = `
                <div class="tt-metric-box highlight">
                    <div>
                        <span class="tt-metric-val" style="color:${hex}">${formatNumber(cf.peatonesTotal)} personas</span>
                        <span class="tt-metric-lbl">Total sumado en ambas plazas</span>
                    </div>
                    <div style="text-align:right">
                        <span class="tt-metric-val">${Math.round(cf.peatonesMin)} por min</span>
                        <span class="tt-metric-lbl">Promedio combinado</span>
                    </div>
                </div>
                <div class="tt-metric-box">
                    <span class="tt-city-tag">Valparaíso (${cv.shortLabel})</span>
                    <span class="tt-metric-val">${formatNumber(cv.peatonesTotal)} personas</span>
                    <span class="tt-metric-lbl">${Math.round(cv.peatonesMin)} por min • ${cv.cruceInformalPct}% cruza libre</span>
                </div>
                <div class="tt-metric-box">
                    <span class="tt-city-tag">Bs. As. (${cb.shortLabel})</span>
                    <span class="tt-metric-val">${formatNumber(cb.peatonesTotal)} personas</span>
                    <span class="tt-metric-lbl">${Math.round(cb.peatonesMin)} por min • ${cb.cruceInformalPct}% cruza libre</span>
                </div>
            `;
            ttData.innerText = cf.data;
            tooltip.style.borderLeftColor = hex;
            tooltip.classList.add('visible');
            return;
        }

        const cityKey = (forcedCity === 'valpo' || forcedCity === 'baires') ? forcedCity : territoryMode;
        const c = DATASETS[cityKey].corners[cornerId];
        const cityName = cityKey === 'valpo' ? 'VALPARAÍSO' : 'BUENOS AIRES';
        const isMirrorWave = (showOppositeSide && cityKey !== territoryMode);

        ttBadge.innerText = mode === 'wave'
            ? `${isMirrorWave ? cityName + ' (ABAJO)' : 'ONDA ' + g.colorName.toUpperCase()}`
            : `ESQUINA ${cornerId} • ${g.colorName.toUpperCase()}`;
        ttBadge.style.background = hex;
        ttBadge.style.color = (!isLightMode && Number(cornerId) === 2) ? '#111' : '#fff';

        if (mode === 'wave' && targetCornerId && DATASETS[cityKey].corners[targetCornerId] && String(targetCornerId) !== String(cornerId)) {
            ttRoute.innerText = `Camino hacia ${DATASETS[cityKey].corners[targetCornerId].shortLabel}`;
        } else {
            ttRoute.innerText = `Conteo de ${c.minutosObs} minutos`;
        }

        ttTitle.innerText = c.fullName;
        ttMetrics.innerHTML = `
            <div class="tt-metric-box highlight">
                <div>
                    <span class="tt-metric-val" style="color:${hex}">${formatNumber(c.peatonesTotal)} personas</span>
                    <span class="tt-metric-lbl">Pasaron por esta esquina</span>
                </div>
                <div style="text-align:right">
                    <span class="tt-metric-val">${Math.round(c.peatonesMin)} por min</span>
                    <span class="tt-metric-lbl">Ritmo promedio</span>
                </div>
            </div>
            <div class="tt-metric-box">
                <span class="tt-metric-val">${c.box1Val}</span>
                <span class="tt-metric-lbl">${c.box1Lbl}</span>
            </div>
            <div class="tt-metric-box">
                <span class="tt-metric-val">${c.box2Val}</span>
                <span class="tt-metric-lbl">${c.box2Lbl}</span>
            </div>
        `;
        ttData.innerText = c.data;
        tooltip.style.borderLeftColor = hex;
        tooltip.classList.add('visible');
    }

    function renderSpecialTooltip(ud) {
        const ds = DATASETS[territoryMode];
        ttBadge.style.color = '#fff';

        maybeTriggerFirstHoverGuide();

        if (ud.type === 'scenario') {
            const s = ds.scenarios[ud.id];
            ttBadge.innerText = s.badge;
            ttBadge.style.background = s.color || (isLightMode ? '#111115' : 'rgba(255,255,255,0.2)');
            ttRoute.innerText = s.corners.map(cid => ds.corners[cid].shortLabel).join(' ↔ ');
            ttTitle.innerText = s.name;

            if (territoryMode === 'fusion') {
                ttMetrics.innerHTML = `
                    <div class="tt-metric-box highlight">
                        <div>
                            <span class="tt-metric-val">${s.peatonesCombinados}</span>
                            <span class="tt-metric-lbl">Personas sumadas en estos accesos</span>
                        </div>
                        <div style="text-align:right">
                            <span class="tt-metric-val" style="font-size:0.92em">${s.flujoCombinado}</span>
                            <span class="tt-metric-lbl">Comportamiento</span>
                        </div>
                    </div>
                    <div class="tt-metric-box">
                        <span class="tt-city-tag">${s.subLeftLabel}</span>
                        <span class="tt-metric-val" style="font-size:0.88em">${s.subLeftVal}</span>
                    </div>
                    <div class="tt-metric-box">
                        <span class="tt-city-tag">${s.subRightLabel}</span>
                        <span class="tt-metric-val" style="font-size:0.88em">${s.subRightVal}</span>
                    </div>
                `;
            } else {
                const c1 = ds.corners[s.corners[0]];
                const c2 = ds.corners[s.corners[1]];
                ttMetrics.innerHTML = `
                    <div class="tt-metric-box highlight">
                        <div>
                            <span class="tt-metric-val">${s.peatonesCombinados}</span>
                            <span class="tt-metric-lbl">Suma entre ambas esquinas</span>
                        </div>
                        <div style="text-align:right">
                            <span class="tt-metric-val">${s.flujoCombinado}</span>
                            <span class="tt-metric-lbl">Flujo combinado</span>
                        </div>
                    </div>
                    <div class="tt-metric-box">
                        <span class="tt-metric-val">${formatNumber(c1.peatonesTotal)} personas</span>
                        <span class="tt-metric-lbl">Por ${c1.shortLabel}</span>
                    </div>
                    <div class="tt-metric-box">
                        <span class="tt-metric-val">${formatNumber(c2.peatonesTotal)} personas</span>
                        <span class="tt-metric-lbl">Por ${c2.shortLabel}</span>
                    </div>
                `;
            }
            ttData.innerText = s.data;
            tooltip.style.borderLeftColor = s.color || '#111115';
        } else if (ud.type === 'friction') {
            const f = ds.frictions[ud.id];
            ttBadge.innerText = f.badge;
            ttBadge.style.background = f.hex || '#ff4444';
            ttRoute.innerText = f.statsTag;
            ttTitle.innerText = f.name;
            ttMetrics.innerHTML = f.metricsHtml;
            ttData.innerText = f.data;
            tooltip.style.borderLeftColor = f.hex || '#ff4444';
        } else if (ud.type === 'map') {
            ttBadge.innerText = 'MAPA Y CALLES';
            ttBadge.style.background = isLightMode ? '#111115' : 'rgba(255,255,255,0.2)';
            ttRoute.innerText = ds.mapRoute;
            ttTitle.innerText = ds.mapTitle;
            ttMetrics.innerHTML = `
                <div class="tt-metric-box highlight">
                    <div>
                        <span class="tt-metric-val">${ds.mapMetricLeftVal}</span>
                        <span class="tt-metric-lbl">${ds.mapMetricLeftLbl}</span>
                    </div>
                    <div style="text-align:right">
                        <span class="tt-metric-val">${ds.mapMetricRightVal}</span>
                        <span class="tt-metric-lbl">${ds.mapMetricRightLbl}</span>
                    </div>
                </div>
            `;
            ttData.innerText = ds.mapDesc;
            tooltip.style.borderLeftColor = isLightMode ? '#111115' : '#fff';
        }
        tooltip.classList.add('visible');
    }

    // --- RESALTADO DE ONDAS POR ESQUINA / COLOR ---
    function setWaveHighlight(cornerId, specificBaseLine = null) {
        highlightedCornerId = cornerId;
        highlightedBaseLine = specificBaseLine;

        baseLines.forEach(line => {
            const isBaires = line.userData.city === 'baires';
            let defaultOp = isLightMode ? 0.42 : 0.17;

            if (territoryMode === 'fusion' && fusionSplitVisual) {
                defaultOp = isBaires
                    ? (isLightMode ? 0.16 : 0.08)
                    : (isLightMode ? 0.56 : 0.26);
            } else if (territoryMode !== 'fusion' && line.userData.city !== territoryMode) {
                defaultOp = isLightMode ? 0.28 : 0.12;
            }

            let targetOp = defaultOp;
            if (cornerId) {
                if (line === specificBaseLine) {
                    targetOp = isLightMode ? 1.0 : 0.92;
                } else if (String(line.userData.cornerId) === String(cornerId)) {
                    targetOp = isLightMode ? 0.75 : 0.48;
                } else {
                    targetOp = isLightMode ? 0.06 : 0.03;
                }
            }

            line.material.opacity = targetOp;
            if (line.userData.companionLine) {
                line.userData.companionLine.material.opacity = targetOp * 0.85;
            }
        });
    }

    // --- ETIQUETAS 3D DE ESQUINAS ---
    function drawCornerLabelCanvas(id) {
        const node = cornerNodes[id];
        const canvas = (node && node.canvas) ? node.canvas : document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        canvas.width = 560;
        canvas.height = 128;
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const hex = getCornerActiveHex(id);
        const labelText = DATASETS[territoryMode].corners[id].spriteText;

        ctx.font = '900 33px Montserrat, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        if (isLightMode) {
            ctx.shadowColor = 'rgba(255, 255, 255, 0.96)';
            ctx.shadowBlur = 12;
            ctx.lineWidth = 4;
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
            ctx.strokeText(labelText, canvas.width / 2, canvas.height / 2);
            ctx.fillStyle = hex;
            ctx.fillText(labelText, canvas.width / 2, canvas.height / 2);
        } else {
            ctx.shadowColor = 'rgba(0, 0, 0, 1)';
            ctx.shadowBlur = 15;
            ctx.fillStyle = hex;
            ctx.fillText(labelText, canvas.width / 2, canvas.height / 2);
        }

        if (node) node.canvas = canvas;
        return canvas;
    }

    // --- MARCO HORIZONTAL DEL ESPEJO (SOLO CUANDO SE VEN AMBAS CIUDADES EN ESPEJO) ---
    const seamPoints = [
        new THREE.Vector3(-310, 0, -195),
        new THREE.Vector3(310, 0, -195),
        new THREE.Vector3(310, 0, 195),
        new THREE.Vector3(-310, 0, 195),
        new THREE.Vector3(-310, 0, -195)
    ];
    const seamMat = new THREE.LineBasicMaterial({
        color: 0x111115,
        transparent: true,
        opacity: 0.15,
        depthWrite: false
    });
    horizonSeamGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(seamPoints), seamMat));
    horizonSeamGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-310, 0, 0), new THREE.Vector3(310, 0, 0)]), seamMat));
    horizonSeamGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, -195), new THREE.Vector3(0, 0, 195)]), seamMat));

    // --- NODOS DE ESQUINAS Y ZONAS (SIN CÍRCULO NEGRO CENTRAL EN RECORRIDOS) ---
    function createSceneNodes() {
        for (let key in cornerGeometry) {
            const g = cornerGeometry[key];
            cornerNodes[key] = {};
            const canvas = drawCornerLabelCanvas(key);

            const texture = new THREE.CanvasTexture(canvas);
            texture.minFilter = THREE.LinearFilter;

            const spriteMat = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
            const sprite = new THREE.Sprite(spriteMat);
            sprite.scale.set(195, 45, 1);
            sprite.position.set(g.x, 38, g.z);
            sprite.userData = { baseY: 38, phase: Number(key) * 1.1 };

            const dotGeo = new THREE.SphereGeometry(6, 20, 20);
            const dotMat = new THREE.MeshBasicMaterial({ color: getCornerActiveColor(key) });
            const dot = new THREE.Mesh(dotGeo, dotMat);
            dot.position.set(g.x, 0, g.z);

            const vAnchor = new THREE.Mesh(new THREE.SphereGeometry(4.2, 14, 14), dotMat);
            vAnchor.position.set(g.x, 0, g.z);
            valpoBaseDotsGroup.add(vAnchor);

            const bAnchor = new THREE.Mesh(new THREE.SphereGeometry(4.2, 14, 14), dotMat);
            bAnchor.position.set(g.x, 0, g.z);
            bairesBaseDotsGroup.add(bAnchor);

            const ringGeo = new THREE.RingGeometry(9, 13.5, 32);
            const ringMat = new THREE.MeshBasicMaterial({
                color: getCornerActiveColor(key),
                side: THREE.DoubleSide,
                transparent: true,
                opacity: 0.65,
                blending: THREE.NormalBlending,
                depthWrite: false
            });
            const ring = new THREE.Mesh(ringGeo, ringMat);
            ring.rotation.x = Math.PI / 2;
            ring.position.set(g.x, 0.7, g.z);
            ring.userData = { phase: Number(key) * 0.9, baseOpacity: 0.65 };
            effectsGroup.add(ring);

            const hitGeo = new THREE.SphereGeometry(44, 12, 12);
            const hitMat = new THREE.MeshBasicMaterial({ visible: false });
            const hitbox = new THREE.Mesh(hitGeo, hitMat);
            hitbox.position.set(g.x, 0, g.z);
            hitbox.userData = { type: 'corner', id: key, dotMesh: dot };

            labelsGroup.add(sprite, dot, hitbox);
            hitboxes.push(hitbox);

            cornerNodes[key] = {
                canvas,
                texture,
                sprite,
                dot,
                vAnchor,
                bAnchor,
                ring,
                hitbox
            };
        }

        ['vehiculos', 'personas', 'desorientacion'].forEach(fKey => {
            const fInit = DATASETS.valpo.frictions[fKey];

            const hitGeo = new THREE.CylinderGeometry(1, 1, 240, 16);
            const hitMesh = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ visible: false }));
            hitMesh.scale.set(fInit.r * 0.95, 1, fInit.r * 0.95);
            hitMesh.position.set(fInit.x, 80, fInit.z);
            hitMesh.userData = { type: 'friction', id: fKey };
            labelsGroup.add(hitMesh);
            hitboxes.push(hitMesh);
            frictionHitboxes[fKey] = hitMesh;

            const fRingGeo = new THREE.RingGeometry(0.70, 0.76, 48);
            const fRingMat = new THREE.MeshBasicMaterial({
                color: 0xd91e26,
                side: THREE.DoubleSide,
                transparent: true,
                opacity: 0,
                blending: THREE.NormalBlending,
                depthWrite: false
            });
            const fRing = new THREE.Mesh(fRingGeo, fRingMat);
            fRing.rotation.x = Math.PI / 2;
            fRing.scale.set(fInit.r, fInit.r, 1);
            fRing.position.set(fInit.x, 1.1, fInit.z);
            fRing.visible = false;
            effectsGroup.add(fRing);
            frictionRings[fKey] = fRing;
        });

        // Hitboxes invisibles suaves para los recorridos (SIN círculo sólido en el medio)
        ['intermodal', 'laboral', 'paseo'].forEach(sKey => {
            const sInit = DATASETS.valpo.scenarios[sKey];
            const hitGeo = new THREE.SphereGeometry(95, 12, 12);
            const hitMat = new THREE.MeshBasicMaterial({ visible: false });
            const hitbox = new THREE.Mesh(hitGeo, hitMat);
            hitbox.position.set(sInit.x, 28, sInit.z);
            hitbox.userData = { type: 'scenario', id: sKey };
            labelsGroup.add(hitbox);
            hitboxes.push(hitbox);
            scenarioHitboxes[sKey] = hitbox;
        });
    }

    // --- SELECCIÓN PONDERADA POR FLUJO PEATONAL DE CADA CIUDAD ---
    function pickWeightedCornerForCity(activeIds, cityKey) {
        const cityCorners = DATASETS[cityKey].corners;
        let totalWeight = 0;
        for (let i = 0; i < activeIds.length; i++) {
            totalWeight += cityCorners[activeIds[i]].peatonesMin;
        }
        let r = Math.random() * totalWeight;
        for (let i = 0; i < activeIds.length; i++) {
            const id = activeIds[i];
            r -= cityCorners[id].peatonesMin;
            if (r <= 0) return id;
        }
        return activeIds[activeIds.length - 1];
    }

    function clearGroupChildren(group) {
        while (group.children.length > 0) {
            const child = group.children[0];
            if (child.geometry) child.geometry.dispose();
            if (child.material) child.material.dispose();
            group.remove(child);
        }
    }

    // --- GENERADOR DE ONDAS POR CIUDAD ---
    function populateCityThreads(cityKey, targetGroup, activeIds, densityScale = 1.0) {
        const isBaires = cityKey === 'baires';
        const blendMode = isLightMode ? THREE.NormalBlending : THREE.AdditiveBlending;
        const baseOpacity = isLightMode ? 0.42 : 0.17;

        const fullCityFlow = isBaires ? 100.9 : 136.6;
        const baseCityMaxThreads = isBaires ? 210 : 275;

        let totalThreads = Math.round(baseCityMaxThreads * densityScale);
        if (activeScenario === 'intermodal') {
            totalThreads = Math.round((isBaires ? 160 : 190) * densityScale);
        } else if (activeScenario === 'laboral') {
            totalThreads = Math.round((isBaires ? 120 : 135) * densityScale);
        } else if (activeScenario === 'paseo') {
            totalThreads = Math.round((isBaires ? 85 : 95) * densityScale);
        } else if (activeIds.length < 6) {
            const sumFlow = activeIds.reduce((acc, id) => acc + DATASETS[cityKey].corners[id].peatonesMin, 0);
            totalThreads = Math.max(36, Math.round((sumFlow / fullCityFlow) * baseCityMaxThreads * densityScale));
        }

        // Menor densidad al activar dificultades para que las modulaciones sean sutiles, limpias y legibles
        const activeFrictionCount = (frictions.vehiculos ? 1 : 0) + (frictions.personas ? 1 : 0) + (frictions.desorientacion ? 1 : 0);
        if (activeFrictionCount > 0) {
            const frictionDensityFactor = activeFrictionCount === 1 ? 0.65 : 0.55;
            totalThreads = Math.max(28, Math.round(totalThreads * frictionDensityFactor));
        }

        const activeFrictionDefs = territoryMode === 'fusion'
            ? DATASETS.fusion.frictions
            : DATASETS[cityKey].frictions;

        for (let i = 0; i < totalThreads; i++) {
            const startId = pickWeightedCornerForCity(activeIds, cityKey);
            let targetId = startId;

            if (activeIds.length > 1) {
                const otherIds = activeIds.filter(id => id !== startId);
                targetId = pickWeightedCornerForCity(otherIds, cityKey);
            }

            const c1 = cornerGeometry[startId];
            const c2 = targetId === startId ? { x: 0, z: 0 } : cornerGeometry[targetId];
            const activeCol = getCornerActiveColor(startId);

            const points = [];
            const segments = 80;
            const distance = Math.hypot(c2.x - c1.x, c2.z - c1.z);
            const elevationFactor = isBaires ? 0.22 : 0.25;
            const baseElevation = distance * elevationFactor;

            const rSeedA = Math.random() * Math.PI * 2;
            const rSeedB = Math.random() * Math.PI * 2;
            const laneOffset = (Math.random() - 0.5) * (isBaires ? 34 : 28);

            for (let j = 0; j <= segments; j++) {
                const t = j / segments;
                let px = c1.x + (c2.x - c1.x) * t;
                let pz = c1.z + (c2.z - c1.z) * t;
                const envelope = Math.sin(t * Math.PI);
                let py = envelope * (15 + baseElevation);

                if (activeScenario === 'intermodal') {
                    px += (Math.sin(t * Math.PI * 2 + rSeedA) * 10 + laneOffset * 0.72) * envelope;
                    pz += Math.cos(t * Math.PI * 2 + rSeedB) * 9 * envelope;
                    py = envelope * ((isBaires ? 22 : 18) + distance * 0.18) + Math.sin(t * Math.PI * 3 + rSeedA) * 6 * envelope;
                } else if (activeScenario === 'laboral') {
                    const spikeAmp = isBaires ? 38 : 55;
                    px += Math.sin(t * 17 + rSeedA) * (isBaires ? 11 : 14) * envelope;
                    pz += (laneOffset * 0.5 + Math.sin(t * 15 + rSeedB) * 10) * envelope;
                    const dodgeSpike = Math.exp(-Math.pow((t - 0.5) * 5.5, 2)) * Math.abs(Math.sin(j * 3.5 + rSeedA)) * spikeAmp;
                    py = envelope * (10 + distance * 0.12) + dodgeSpike;
                } else if (activeScenario === 'paseo') {
                    px += Math.sin(t * 4.5 + rSeedA) * (isBaires ? 48 : 42) * envelope;
                    pz += (Math.cos(t * 4 + rSeedB) * (isBaires ? 52 : 46) + laneOffset * 1.35) * envelope;
                    py = envelope * (30 + distance * 0.31) + Math.sin(t * 6 + rSeedB) * 14 * envelope;
                } else {
                    const freqX = isBaires ? 7.5 : 10.5;
                    const freqZ = isBaires ? 8.5 : 12.0;
                    const amp = isBaires ? 19 : 23;
                    px += Math.sin(t * freqX + rSeedA) * amp * envelope;
                    pz += Math.sin(t * freqZ + rSeedB) * amp * envelope;
                    if (territoryMode === 'fusion' && isBaires) {
                        py += 8 * envelope;
                    }
                }

                if (frictions.vehiculos) {
                    const fz = activeFrictionDefs.vehiculos;
                    const distV = Math.hypot(px - fz.x, pz - fz.z);
                    if (distV < fz.r) {
                        const smoothInf = Math.pow(1 - (distV / fz.r), 1.45) * envelope;
                        const mult = (territoryMode === 'fusion' && isBaires) ? 0.6 : 1.0;
                        const pulseCrest = 0.5 + 0.5 * Math.sin(t * Math.PI * 6 + rSeedA * 0.35);
                        px += Math.sin(t * Math.PI * 3 + rSeedA * 0.3) * 4 * smoothInf * mult;
                        py += pulseCrest * 28 * smoothInf * mult;
                    }
                }

                if (frictions.personas) {
                    const fz = activeFrictionDefs.personas;
                    const distP = Math.hypot(px - fz.x, pz - fz.z);
                    if (distP < fz.r) {
                        const smoothInf = Math.pow(1 - (distP / fz.r), 1.35) * envelope;
                        px += Math.sin(t * Math.PI * 4 + rSeedA * 0.4) * 11 * smoothInf;
                        pz += Math.cos(t * Math.PI * 4 + rSeedB * 0.4) * 11 * smoothInf;
                        py = Math.max(4, py * (1 - 0.48 * smoothInf));
                    }
                }

                if (frictions.desorientacion) {
                    const fz = activeFrictionDefs.desorientacion;
                    const distD = Math.hypot(px - fz.x, pz - fz.z);
                    if (distD < fz.r) {
                        const smoothInf = Math.pow(1 - (distD / fz.r), 1.35) * envelope;
                        const mult = (territoryMode === 'fusion' && isBaires) ? 0.55 : 1.0;
                        px += Math.sin(t * Math.PI * 2 + rSeedA * 0.35) * 22 * smoothInf * mult;
                        pz += Math.cos(t * Math.PI * 2 + rSeedB * 0.35) * 22 * smoothInf * mult;
                        py += Math.sin(t * Math.PI * 2 + rSeedA * 0.35) * 7 * smoothInf * mult;
                    }
                }

                points.push(new THREE.Vector3(px, py, pz));
            }

            const curve = new THREE.CatmullRomCurve3(points);
            const smoothPoints = curve.getPoints(145);
            const baseGeometry = new THREE.BufferGeometry().setFromPoints(smoothPoints);
            baseGeometry.setDrawRange(0, 0);

            const pulseGeometry = baseGeometry.clone();

            let speedMultiplier = isBaires ? 0.95 : 1.04;
            if (activeScenario === 'intermodal') speedMultiplier = 1.18;
            else if (activeScenario === 'laboral') speedMultiplier = 1.85;
            else if (activeScenario === 'paseo') speedMultiplier = 0.54;

            const growthSpeed = ((Math.random() * 1.15) + 0.65) * speedMultiplier;

            const baseMaterial = new THREE.LineBasicMaterial({
                color: activeCol,
                transparent: true,
                opacity: baseOpacity,
                blending: blendMode,
                depthWrite: false
            });
            const baseLine = new THREE.Line(baseGeometry, baseMaterial);
            baseLine.userData = {
                type: 'base',
                city: cityKey,
                sideGroup: isBaires ? bairesSideGroup : valpoSideGroup,
                cornerId: startId,
                targetCornerId: targetId,
                currentPoint: 0,
                totalPoints: smoothPoints.length,
                speed: growthSpeed
            };
            targetGroup.add(baseLine);
            baseLines.push(baseLine);

            const companionLine = new THREE.Line(baseGeometry, baseMaterial.clone());
            companionLine.position.set(1.1, 0.7, 1.1);
            companionLine.visible = isLightMode;
            companionLine.userData = {
                type: 'companion_base',
                city: cityKey,
                cornerId: startId
            };
            baseLine.userData.companionLine = companionLine;
            targetGroup.add(companionLine);

            const pulseMaterial = new THREE.LineBasicMaterial({
                color: activeCol,
                transparent: true,
                opacity: 1.0,
                blending: blendMode,
                depthWrite: false
            });
            const pulseLine = new THREE.Line(pulseGeometry, pulseMaterial);
            pulseLine.userData = {
                type: 'pulse',
                city: cityKey,
                cornerId: startId,
                targetCornerId: targetId,
                currentPoint: Math.random() * 40,
                totalPoints: smoothPoints.length,
                speed: growthSpeed * (isBaires ? 1.65 : 1.52)
            };
            targetGroup.add(pulseLine);

            const companionPulse = new THREE.Line(pulseGeometry, pulseMaterial);
            companionPulse.position.set(-1.1, 0.8, -1.1);
            companionPulse.visible = isLightMode;
            companionPulse.userData = {
                type: 'companion_pulse',
                city: cityKey,
                cornerId: startId
            };
            pulseLine.userData.companionPulse = companionPulse;
            targetGroup.add(companionPulse);
        }
    }

    function generateThreads(animateTransition = true) {
        baseLines.length = 0;
        highlightedCornerId = null;
        highlightedBaseLine = null;

        clearGroupChildren(valpoThreadsGroup);
        clearGroupChildren(bairesThreadsGroup);

        const activeIds = Object.keys(activeCorners).filter(k => activeCorners[k]);
        if (activeIds.length < 1) return;

        const densityScale = territoryMode === 'fusion' ? 0.68 : 0.94;

        // Cuando se selecciona un Recorrido o se filtran esquinas específicas de una sola ciudad, NUNCA se duplican flujos en la ciudad inferior
        const isSingleCityIsolated = (territoryMode !== 'fusion') && (Boolean(activeScenario) || activeIds.length < 6);
        if (isSingleCityIsolated && territoryMode === 'valpo') {
            populateCityThreads('valpo', valpoThreadsGroup, activeIds, densityScale);
        } else if (isSingleCityIsolated && territoryMode === 'baires') {
            populateCityThreads('baires', bairesThreadsGroup, activeIds, densityScale);
        } else {
            populateCityThreads('valpo', valpoThreadsGroup, activeIds, densityScale);
            populateCityThreads('baires', bairesThreadsGroup, activeIds, densityScale);
        }

        updateHemisphereVisibility();
        setWaveHighlight(null, null);

        if (animateTransition && typeof gsap !== 'undefined') {
            gsap.killTweensOf(valpoThreadsGroup.scale);
            gsap.killTweensOf(bairesThreadsGroup.scale);
            gsap.fromTo(valpoThreadsGroup.scale, { y: 0.08 }, { y: 1, duration: 0.9, ease: "expo.out" });
            gsap.fromTo(bairesThreadsGroup.scale, { y: 0.08 }, { y: 1, duration: 0.9, ease: "expo.out" });
        }
    }

    // =========================================================================
    // PLANIMETRÍA CAD FIEL: PLAZA SOTOMAYOR Y PLAZA DE MAYO (ENCENDIDA AL INICIO)
    // =========================================================================
    const planeGeo = new THREE.PlaneGeometry(1050, 1050);
    const planeMat = new THREE.MeshBasicMaterial({ color: 0xf4f3ef, side: THREE.DoubleSide, transparent: true, opacity: 0, depthWrite: false });
    const plane = new THREE.Mesh(planeGeo, planeMat);
    plane.rotation.x = Math.PI / 2;
    plane.position.y = 0;
    plane.userData = { type: 'map' };
    concretoGroup.add(plane);
    hitboxes.push(plane);

    const gridDark = new THREE.GridHelper(1050, 35, 0x3f4152, 0x181924);
    gridDark.position.y = -1;
    gridDark.visible = false;
    concretoGroup.add(gridDark);

    const gridLight = new THREE.GridHelper(1050, 35, 0x8b8b98, 0xd4d2ca);
    gridLight.position.y = -1;
    gridLight.visible = true;
    concretoGroup.add(gridLight);

    const cadMatValpo = new THREE.LineBasicMaterial({ color: 0x181a20, transparent: true, opacity: 0.85 });
    const cadSubMatValpo = new THREE.LineBasicMaterial({ color: 0x525665, transparent: true, opacity: 0.42 });

    const cadMatBaires = new THREE.LineBasicMaterial({ color: 0x181a20, transparent: true, opacity: 0.85 });
    const cadSubMatBaires = new THREE.LineBasicMaterial({ color: 0x525665, transparent: true, opacity: 0.42 });

    function addCadBox(parent, w, h, d, x, y, z, mat) {
        const geo = new THREE.BoxGeometry(w, h, d);
        const edges = new THREE.EdgesGeometry(geo);
        geo.dispose();
        const seg = new THREE.LineSegments(edges, mat);
        seg.position.set(x, y + h / 2, z);
        parent.add(seg);
        return seg;
    }

    function addCadCylinder(parent, rTop, rBot, h, radialSegs, x, y, z, mat, rotY = 0) {
        const geo = new THREE.CylinderGeometry(rTop, rBot, h, radialSegs);
        const edges = new THREE.EdgesGeometry(geo, 12);
        geo.dispose();
        const seg = new THREE.LineSegments(edges, mat);
        seg.position.set(x, y + h / 2, z);
        seg.rotation.y = rotY;
        parent.add(seg);
        return seg;
    }

    function addCadPolygonExtrusion(parent, ptsXZ, height, mat, yBase = 0) {
        const shape = new THREE.Shape();
        ptsXZ.forEach(([px, pz], idx) => {
            if (idx === 0) shape.moveTo(px, -pz);
            else shape.lineTo(px, -pz);
        });
        shape.closePath();

        const extrudeGeo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 20 });
        extrudeGeo.rotateX(-Math.PI / 2);
        const edges = new THREE.EdgesGeometry(extrudeGeo, 14);
        extrudeGeo.dispose();
        const seg = new THREE.LineSegments(edges, mat);
        seg.position.y = yBase;
        parent.add(seg);
        return seg;
    }

    function addGroundPolyline(parent, ptsXZ, y, mat, closed = false) {
        const vecs = ptsXZ.map(([px, pz]) => new THREE.Vector3(px, y, pz));
        if (closed && vecs.length > 0) vecs.push(vecs[0].clone());
        const geo = new THREE.BufferGeometry().setFromPoints(vecs);
        const line = new THREE.Line(geo, mat);
        parent.add(line);
        return line;
    }

    function addZebraCrosswalk(parent, x, z, length, width, horizontal, mat) {
        const stripes = 5;
        for (let i = 0; i < stripes; i++) {
            const offset = ((i / (stripes - 1)) - 0.5) * length;
            if (horizontal) {
                addGroundPolyline(parent, [[x + offset, z - width / 2], [x + offset, z + width / 2]], 0.6, mat);
            } else {
                addGroundPolyline(parent, [[x - width / 2, z + offset], [x + width / 2, z + offset]], 0.6, mat);
            }
        }
    }

    function createGroundMapLabel(text, x, z, rotZDeg = 0, widthWorld = 150, fontPx = 28, isLandmark = false) {
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 96;
        const tex = new THREE.CanvasTexture(canvas);
        tex.minFilter = THREE.LinearFilter;

        const mat = new THREE.MeshBasicMaterial({
            map: tex,
            transparent: true,
            opacity: 0.9,
            depthWrite: false,
            side: THREE.DoubleSide
        });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(widthWorld, widthWorld * (96 / 512)), mat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.rotation.z = (rotZDeg * Math.PI) / 180;
        mesh.position.set(x, 1.2, z);
        mesh.userData = { canvas, tex, text, fontPx, isLandmark };
        return mesh;
    }

    function redrawGroundMapLabels(list, tintHex = null) {
        list.forEach(mesh => {
            const { canvas, tex, text, fontPx, isLandmark } = mesh.userData;
            const ctx = canvas.getContext('2d');
            ctx.clearRect(0, 0, canvas.width, canvas.height);

            ctx.font = `${isLandmark ? '900' : '800'} ${fontPx}px Montserrat, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';

            if (tintHex) {
                ctx.fillStyle = tintHex;
            } else if (isLightMode) {
                ctx.fillStyle = isLandmark ? '#111116' : '#3e414d';
            } else {
                ctx.fillStyle = isLandmark ? '#e8ecf4' : '#9aa4b8';
            }
            ctx.fillText(text, canvas.width / 2, canvas.height / 2);
            tex.needsUpdate = true;
        });
    }

    // 1. PLAZA SOTOMAYOR (VALPARAÍSO)
    const sotomayorBlocksGroup = new THREE.Group();
    concretoGroup.add(sotomayorBlocksGroup);

    (function buildSotomayorCadMap() {
        addCadBox(sotomayorBlocksGroup, 200, 5, 210, -130, 0, 0, cadMatValpo);
        [-190, -130, -70].forEach(jx => {
            [-55, 15].forEach(jz => {
                addCadBox(sotomayorBlocksGroup, 42, 4, 42, jx, 5, jz, cadSubMatValpo);
                addGroundPolyline(sotomayorBlocksGroup, [[jx - 21, jz - 21], [jx + 21, jz + 21]], 5.5, cadSubMatValpo);
                addGroundPolyline(sotomayorBlocksGroup, [[jx + 21, jz - 21], [jx - 21, jz + 21]], 5.5, cadSubMatValpo);
            });
        });

        addCadBox(sotomayorBlocksGroup, 200, 5, 210, 130, 0, 0, cadMatValpo);
        addCadCylinder(sotomayorBlocksGroup, 30, 34, 8, 16, 140, 5, 0, cadMatValpo);
        addCadBox(sotomayorBlocksGroup, 20, 26, 20, 140, 13, 0, cadMatValpo);
        addCadCylinder(sotomayorBlocksGroup, 2, 6, 18, 8, 140, 39, 0, cadMatValpo);
        addGroundPolyline(sotomayorBlocksGroup, [[45, -90], [215, 90]], 5.4, cadSubMatValpo);
        addGroundPolyline(sotomayorBlocksGroup, [[215, -90], [45, 90]], 5.4, cadSubMatValpo);

        addCadPolygonExtrusion(sotomayorBlocksGroup, [
            [-415, -200], [-295, -200], [-295, -320], [-415, -320]
        ], 30, cadMatValpo);
        addCadBox(sotomayorBlocksGroup, 110, 28, 210, -355, 0, 0, cadMatValpo);
        addCadBox(sotomayorBlocksGroup, 40, 42, 46, -308, 0, 0, cadMatValpo);

        addCadBox(sotomayorBlocksGroup, 200, 24, 115, -130, 0, -252, cadMatValpo);
        addCadBox(sotomayorBlocksGroup, 200, 24, 115, 130, 0, -252, cadMatValpo);
        addCadBox(sotomayorBlocksGroup, 135, 20, 115, 365, 0, -252, cadMatValpo);
        addCadBox(sotomayorBlocksGroup, 135, 22, 210, 365, 0, 0, cadMatValpo);

        addCadBox(sotomayorBlocksGroup, 115, 26, 120, -355, 0, 255, cadMatValpo);
        addCadBox(sotomayorBlocksGroup, 200, 28, 120, -130, 0, 255, cadMatValpo);
        addCadBox(sotomayorBlocksGroup, 200, 26, 120, 130, 0, 255, cadMatValpo);
        addCadBox(sotomayorBlocksGroup, 135, 24, 120, 365, 0, 255, cadMatValpo);

        [-260, 0, 260].forEach(cx => {
            addZebraCrosswalk(sotomayorBlocksGroup, cx, -120, 34, 16, true, cadSubMatValpo);
            addZebraCrosswalk(sotomayorBlocksGroup, cx, 120, 34, 16, true, cadSubMatValpo);
        });
        [-150, 150].forEach(cz => {
            addZebraCrosswalk(sotomayorBlocksGroup, -225, cz, 32, 16, false, cadSubMatValpo);
            addZebraCrosswalk(sotomayorBlocksGroup, -35, cz, 32, 16, false, cadSubMatValpo);
            addZebraCrosswalk(sotomayorBlocksGroup, 225, cz, 32, 16, false, cadSubMatValpo);
        });

        const labelsDef = [
            ["CALLE PRAT", -260, 0, 90, 145, 25, false],
            ["CALLE COCHRANE", 0, 0, 90, 165, 24, false],
            ["CALLE BLANCO", 260, 0, 90, 155, 25, false],
            ["SOTOMAYOR NORTE", 0, -150, 0, 175, 23, false],
            ["SOTOMAYOR SUR", 0, 150, 0, 175, 23, false],
            ["MONUMENTO IQUIQUE", 140, 74, 0, 175, 22, true],
            ["EDIFICIO ARMADA", -355, 0, 90, 170, 23, true],
            ["ESTACIÓN PUERTO", 365, -145, 0, 165, 22, true]
        ];
        labelsDef.forEach(def => {
            const lbl = createGroundMapLabel(...def);
            sotomayorBlocksGroup.add(lbl);
            mapLabelPlanesValpo.push(lbl);
        });
    })();

    // 2. PLAZA DE MAYO (BUENOS AIRES)
    const plazaMayoBlocksGroup = new THREE.Group();
    concretoGroup.add(plazaMayoBlocksGroup);

    (function buildPlazaDeMayoCadMap() {
        const plazaPts = [];
        for (let i = 0; i <= 14; i++) {
            const ang = Math.PI * 0.5 + (i / 14) * Math.PI;
            const px = -192 + Math.cos(ang) * 36;
            const pz = -Math.sin(ang) * 114;
            plazaPts.push([px, pz]);
        }
        plazaPts.push([222, 114]);
        plazaPts.push([228, 85]);
        plazaPts.push([228, -85]);
        plazaPts.push([214, -114]);

        addCadPolygonExtrusion(plazaMayoBlocksGroup, plazaPts, 4.5, cadMatBaires, 0);

        const pirX = -38, pirZ = 0;
        addCadCylinder(plazaMayoBlocksGroup, 44, 44, 2.5, 28, pirX, 4.5, pirZ, cadMatBaires);
        addCadCylinder(plazaMayoBlocksGroup, 19, 21, 3.5, 20, pirX, 7, pirZ, cadSubMatBaires);
        addCadBox(plazaMayoBlocksGroup, 14, 12, 14, pirX, 10.5, pirZ, cadMatBaires);
        addCadCylinder(plazaMayoBlocksGroup, 1.4, 6.2, 38, 4, pirX, 22.5, pirZ, cadMatBaires, Math.PI / 4);

        const radialTargets = [
            [-224, 0], [116, 0], [-38, -112], [-38, 112],
            [-198, -92], [-198, 92], [195, -96], [195, 96]
        ];
        radialTargets.forEach(([tx, tz]) => {
            const dx = tx - pirX, dz = tz - pirZ;
            const len = Math.hypot(dx, dz);
            const sx = pirX + (dx / len) * 45;
            const sz = pirZ + (dz / len) * 45;
            addGroundPolyline(plazaMayoBlocksGroup, [[sx, sz], [tx, tz]], 5.0, cadSubMatBaires);
        });

        const belX = 142, belZ = 0;
        addCadCylinder(plazaMayoBlocksGroup, 23, 25, 2.5, 20, belX, 4.5, belZ, cadMatBaires);
        addCadBox(plazaMayoBlocksGroup, 16, 11, 10, belX, 7, belZ, cadMatBaires);
        addCadBox(plazaMayoBlocksGroup, 9, 8, 4.5, belX, 18, belZ, cadMatBaires);
        addCadCylinder(plazaMayoBlocksGroup, 0.6, 1.5, 48, 6, 184, 4.5, 0, cadSubMatBaires);

        for (let vz = -102; vz <= 96; vz += 18) {
            addGroundPolyline(plazaMayoBlocksGroup, [[210, vz], [210, vz + 10]], 5.2, cadSubMatBaires);
        }

        // Casa Rosada
        addCadPolygonExtrusion(plazaMayoBlocksGroup, [
            [296, -114], [342, -114], [342, -96], [396, -96],
            [396, 96],   [342, 96],   [342, 114], [296, 114],
            [296, 32],   [312, 32],   [312, -32], [296, -32]
        ], 32, cadMatBaires);
        addCadBox(plazaMayoBlocksGroup, 22, 12, 64, 309, 24, 0, cadMatBaires);

        // Cabildo y Tridente Poniente (Av. de Mayo, Diagonal Norte y Diagonal Sur)
        addCadPolygonExtrusion(plazaMayoBlocksGroup, [
            [-296, 32], [-296, 122], [-356, 122], [-375, 98], [-375, 32]
        ], 22, cadMatBaires);
        addCadBox(plazaMayoBlocksGroup, 22, 24, 22, -307, 22, 76, cadMatBaires);
        addCadCylinder(plazaMayoBlocksGroup, 2, 11, 12, 8, -307, 46, 76, cadMatBaires);

        addCadPolygonExtrusion(plazaMayoBlocksGroup, [
            [-296, 185], [-296, 320], [-455, 320], [-365, 185]
        ], 25, cadMatBaires);
        addCadPolygonExtrusion(plazaMayoBlocksGroup, [
            [-405, 32], [-465, 32], [-465, 225], [-405, 138]
        ], 26, cadSubMatBaires);

        addCadPolygonExtrusion(plazaMayoBlocksGroup, [
            [-296, -32], [-465, -32], [-465, -235], [-332, -126], [-296, -108]
        ], 28, cadMatBaires);

        addCadPolygonExtrusion(plazaMayoBlocksGroup, [
            [-296, -182], [-372, -182], [-465, -268], [-465, -325], [-296, -325]
        ], 26, cadMatBaires);

        addGroundPolyline(plazaMayoBlocksGroup, [[-465, -28], [-290, -28]], 0.5, cadSubMatBaires);
        addGroundPolyline(plazaMayoBlocksGroup, [[-465, 28], [-290, 28]], 0.5, cadSubMatBaires);
        addGroundPolyline(plazaMayoBlocksGroup, [[-465, -242], [-292, -118]], 0.5, cadSubMatBaires);
        addGroundPolyline(plazaMayoBlocksGroup, [[-465, -262], [-366, -178]], 0.5, cadSubMatBaires);
        addGroundPolyline(plazaMayoBlocksGroup, [[-465, 232], [-292, 124]], 0.5, cadSubMatBaires);
        addGroundPolyline(plazaMayoBlocksGroup, [[-465, 258], [-362, 182]], 0.5, cadSubMatBaires);

        // Catedral, Reconquista y Banco Nación
        addCadBox(plazaMayoBlocksGroup, 96, 26, 132, -192, 0, -256, cadMatBaires);
        addCadBox(plazaMayoBlocksGroup, 84, 20, 18, -192, 0, -184, cadMatBaires);
        addCadPolygonExtrusion(plazaMayoBlocksGroup, [
            [-234, -175], [-150, -175], [-192, -194]
        ], 9, cadMatBaires, 20);
        addCadCylinder(plazaMayoBlocksGroup, 14, 16, 16, 12, -192, 26, -268, cadMatBaires);

        addCadBox(plazaMayoBlocksGroup, 98, 26, 135, -74, 0, -252, cadMatBaires);

        addCadPolygonExtrusion(plazaMayoBlocksGroup, [
            [26, -184], [212, -184], [234, -206], [234, -320], [26, -320]
        ], 32, cadMatBaires);
        addCadCylinder(plazaMayoBlocksGroup, 32, 36, 22, 20, 130, 32, -250, cadMatBaires);

        addCadBox(plazaMayoBlocksGroup, 105, 24, 135, 345, 0, -252, cadSubMatBaires);

        // Borde Sur: Bolívar, Defensa, AFIP y Ministerio de Economía
        addCadPolygonExtrusion(plazaMayoBlocksGroup, [
            [-218, 184], [-26, 184], [-26, 320], [-236, 320], [-236, 202]
        ], 24, cadMatBaires);

        addCadPolygonExtrusion(plazaMayoBlocksGroup, [
            [26, 184], [216, 184], [234, 202], [234, 320], [26, 320]
        ], 30, cadMatBaires);

        addCadBox(plazaMayoBlocksGroup, 108, 32, 135, 348, 0, 252, cadMatBaires);

        addZebraCrosswalk(plazaMayoBlocksGroup, -260, -118, 32, 16, true, cadSubMatBaires);
        addZebraCrosswalk(plazaMayoBlocksGroup, -260, 118, 32, 16, true, cadSubMatBaires);
        addZebraCrosswalk(plazaMayoBlocksGroup, 0, -150, 34, 18, false, cadSubMatBaires);
        addZebraCrosswalk(plazaMayoBlocksGroup, 0, 150, 34, 18, false, cadSubMatBaires);
        addZebraCrosswalk(plazaMayoBlocksGroup, 255, -150, 34, 18, false, cadSubMatBaires);
        addZebraCrosswalk(plazaMayoBlocksGroup, 255, 150, 34, 18, false, cadSubMatBaires);

        const baLabels = [
            ["← AV. RIVADAVIA", 55, -150, 0, 195, 25, false],
            ["AV. HIPÓLITO YRIGOYEN →", 55, 150, 0, 235, 24, false],
            ["AV. DE MAYO", -378, 0, 0, 165, 25, false],
            ["DIAG. NORTE", -395, -182, -37, 160, 23, false],
            ["DIAG. SUR", -395, 182, 37, 155, 23, false],
            ["BOLÍVAR", -260, 0, 90, 140, 24, false],
            ["RECONQUISTA", 0, -248, 90, 155, 22, false],
            ["DEFENSA", 0, 248, 90, 140, 23, false],
            ["BALCARCE", 262, 0, 90, 145, 23, false],
            ["PIRÁMIDE DE MAYO", -38, 66, 0, 180, 22, true],
            ["CASA ROSADA", 352, 0, 90, 175, 25, true],
            ["CABILDO", -334, 78, 90, 130, 24, true],
            ["CATEDRAL", -192, -240, 0, 145, 23, true],
            ["BANCO NACIÓN", 130, -250, 0, 170, 23, true],
            ["MIN. ECONOMÍA", 348, 252, 0, 165, 21, true]
        ];
        baLabels.forEach(def => {
            const lbl = createGroundMapLabel(...def);
            plazaMayoBlocksGroup.add(lbl);
            mapLabelPlanesBaires.push(lbl);
        });
    })();

    // El mapa arranca ENCENDIDO y en su posición natural
    concretoGroup.visible = true;
    concretoGroup.position.y = 0;

    function syncMapBlocksForMode() {
        const mainOp = isLightMode ? 0.85 : 0.78;
        const subOp = isLightMode ? 0.42 : 0.35;
        const lblOp = isLightMode ? 0.90 : 0.85;

        if (territoryMode === 'valpo') {
            sotomayorBlocksGroup.visible = true;
            plazaMayoBlocksGroup.visible = false;
            cadMatValpo.color.setHex(isLightMode ? 0x1e212b : 0x9aa8bc);
            cadSubMatValpo.color.setHex(isLightMode ? 0x666b7c : 0x566075);
            redrawGroundMapLabels(mapLabelPlanesValpo, null);
        } else if (territoryMode === 'baires') {
            sotomayorBlocksGroup.visible = false;
            plazaMayoBlocksGroup.visible = true;
            cadMatBaires.color.setHex(isLightMode ? 0x1e212b : 0x9aa8bc);
            cadSubMatBaires.color.setHex(isLightMode ? 0x666b7c : 0x566075);
            redrawGroundMapLabels(mapLabelPlanesBaires, null);
        } else {
            sotomayorBlocksGroup.visible = true;
            plazaMayoBlocksGroup.visible = true;
            cadMatValpo.color.setHex(isLightMode ? 0x252833 : 0x8d99ae);
            cadSubMatValpo.color.setHex(isLightMode ? 0x727788 : 0x4f586b);
            cadMatBaires.color.setHex(isLightMode ? 0x0f7d94 : 0x3ec6e0);
            cadSubMatBaires.color.setHex(isLightMode ? 0x3b9aae : 0x267e91);
            redrawGroundMapLabels(mapLabelPlanesValpo, null);
            redrawGroundMapLabels(mapLabelPlanesBaires, isLightMode ? '#0f7d94' : '#3ec6e0');
        }

        if (!isAbstract) {
            const fMult = territoryMode === 'fusion' ? 0.70 : 1.0;
            cadMatValpo.opacity = mainOp * fMult;
            cadSubMatValpo.opacity = subOp * fMult;
            cadMatBaires.opacity = mainOp * (territoryMode === 'fusion' ? 0.80 : 1.0);
            cadSubMatBaires.opacity = subOp * (territoryMode === 'fusion' ? 0.80 : 1.0);

            mapLabelPlanesValpo.forEach(m => { m.material.opacity = territoryMode === 'fusion' ? lblOp * 0.62 : lblOp; });
            mapLabelPlanesBaires.forEach(m => { m.material.opacity = territoryMode === 'fusion' ? lblOp * 0.82 : lblOp; });
        }
    }

    // =========================================================================
    // VISIBILIDAD DE CIUDADES Y ACTUALIZACIÓN DE TEXTOS DEL MENÚ
    // =========================================================================
    const sidebarSubtitle = document.getElementById('sidebar-subtitle');
    const leyendaTitle = document.getElementById('leyenda-title');
    const leyendaDesc = document.getElementById('leyenda-desc');
    const titleCorners = document.getElementById('title-corners');
    const titleScenarios = document.getElementById('title-scenarios');
    const titleFrictions = document.getElementById('title-frictions');
    const btnMirrorSide = document.getElementById('btn-mirror-side');
    const mirrorText = document.getElementById('mirror-text');
    const mirrorDot = document.getElementById('mirror-dot');
    const btnTheme = document.getElementById('btn-theme');
    const themeText = document.getElementById('theme-text');
    const btnConcreto = document.getElementById('btn-concreto');

    function areAllSixCornersActive() {
        return Object.values(activeCorners).every(Boolean);
    }

    function syncFusionLockState() {
        if (!fusionTerritoryBtn) return;
        const canFuse = (territoryMode === 'fusion') || (showOppositeSide && !activeScenario && areAllSixCornersActive());
        fusionTerritoryBtn.classList.toggle('locked', !canFuse);
    }

    function updateHemisphereVisibility() {
        const allSixOn = areAllSixCornersActive();
        const ds = DATASETS[territoryMode];

        if (territoryMode === 'valpo') {
            valpoSideGroup.visible = true;
            // Nunca duplicar flujos abajo si se filtran esquinas sueltas o un recorrido individual
            const showMirrorNow = showOppositeSide && !activeScenario && allSixOn;
            bairesSideGroup.visible = showMirrorNow;
            horizonSeamGroup.visible = showMirrorNow && isAbstract;

            if (mirrorText) mirrorText.innerText = 'Ver ambos';
            if (btnMirrorSide) btnMirrorSide.classList.toggle('is-on', showMirrorNow);
            if (mirrorDot) mirrorDot.classList.toggle('active', showMirrorNow);

            if (sidebarSubtitle) {
                sidebarSubtitle.innerText = showMirrorNow
                    ? 'Valparaíso Arriba • Bs. As. Abajo'
                    : 'Plaza Sotomayor • Valparaíso';
            }
        } else if (territoryMode === 'baires') {
            bairesSideGroup.visible = true;
            const showMirrorNow = showOppositeSide && !activeScenario && allSixOn;
            valpoSideGroup.visible = showMirrorNow;
            horizonSeamGroup.visible = showMirrorNow && isAbstract;

            if (mirrorText) mirrorText.innerText = 'Ver ambos';
            if (btnMirrorSide) btnMirrorSide.classList.toggle('is-on', showMirrorNow);
            if (mirrorDot) mirrorDot.classList.toggle('active', showMirrorNow);

            if (sidebarSubtitle) {
                sidebarSubtitle.innerText = showMirrorNow
                    ? 'Buenos Aires Arriba • Valpo Abajo'
                    : 'Plaza de Mayo • Buenos Aires';
            }
        } else {
            valpoSideGroup.visible = true;
            bairesSideGroup.visible = true;
            horizonSeamGroup.visible = false;
            if (mirrorText) mirrorText.innerText = 'Separar';
            if (btnMirrorSide) btnMirrorSide.classList.toggle('is-on', fusionSplitVisual);
            if (mirrorDot) mirrorDot.classList.toggle('active', fusionSplitVisual);
            if (sidebarSubtitle) sidebarSubtitle.innerText = DATASETS.fusion.subtitle;
        }

        if (leyendaTitle) leyendaTitle.innerText = ds.leyendaTitle;
        if (leyendaDesc) leyendaDesc.innerText = ds.leyendaDesc;

        syncFusionLockState();
        if (typeof syncResetButtonVisibility === 'function') {
            syncResetButtonVisibility();
        }
    }

    function applyTerritoryUI() {
        const ds = DATASETS[territoryMode];

        if (leyendaTitle) leyendaTitle.innerText = ds.leyendaTitle;
        if (leyendaDesc) leyendaDesc.innerText = ds.leyendaDesc;
        if (titleCorners) titleCorners.innerText = ds.cornersTitle;
        if (titleScenarios) titleScenarios.innerText = ds.scenariosTitle;
        if (titleFrictions) titleFrictions.innerText = ds.frictionsTitle;

        document.querySelectorAll('.territory-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.territory === territoryMode);
        });

        document.querySelectorAll('.corner-btn').forEach(btn => {
            const id = btn.dataset.corner;
            const labelSpan = btn.querySelector('.btn-label');
            if (labelSpan && ds.corners[id]) {
                labelSpan.innerText = ds.corners[id].btnLabel;
            }
        });

        for (let key in cornerNodes) {
            const node = cornerNodes[key];
            drawCornerLabelCanvas(key);
            if (node.texture) node.texture.needsUpdate = true;
        }

        document.querySelectorAll('.scenario-btn').forEach(btn => {
            const sKey = btn.dataset.scenario;
            const labelSpan = btn.querySelector('.btn-label');
            if (labelSpan && ds.scenarios[sKey]) {
                labelSpan.innerText = ds.scenarios[sKey].btnLabel;
            }
        });

        for (let sKey in scenarioHitboxes) {
            const sData = ds.scenarios[sKey];
            scenarioHitboxes[sKey].position.set(sData.x, 28, sData.z);
        }

        if (activeScenario && ds.scenarios[activeScenario]) {
            const s = ds.scenarios[activeScenario];
            for (let k in activeCorners) {
                const on = s.corners.includes(Number(k));
                activeCorners[k] = on;
                cornerNodes[k].sprite.visible = on;
                cornerNodes[k].dot.visible = on;
                cornerNodes[k].vAnchor.visible = on;
                cornerNodes[k].bAnchor.visible = on;
                cornerNodes[k].ring.visible = on;
            }
            document.querySelectorAll('.corner-btn').forEach(b => {
                b.classList.toggle('active', activeCorners[b.dataset.corner]);
            });
        }

        document.querySelectorAll('.friction-btn').forEach(btn => {
            const fKey = btn.dataset.friction;
            const labelSpan = btn.querySelector('.btn-label');
            if (labelSpan && ds.frictions[fKey]) {
                labelSpan.innerText = ds.frictions[fKey].btnLabel;
            }
        });

        for (let fKey in frictionRings) {
            const fData = ds.frictions[fKey];
            const fRing = frictionRings[fKey];
            const fHit = frictionHitboxes[fKey];
            fRing.position.set(fData.x, 1.1, fData.z);
            fRing.scale.set(fData.r, fData.r, 1);
            fHit.position.set(fData.x, 80, fData.z);
            fHit.scale.set(fData.r * 0.95, 1, fData.r * 0.95);
        }

        syncMapBlocksForMode();
        updateHemisphereVisibility();
    }

    // --- BOTONES DE MAPA Y DE TEMA CLARO/OSCURO ---
    function updateConcretoButtonStyles() {
        if (!isAbstract) {
            btnConcreto.innerText = "OCULTAR MAPA Y CALLES";
            if (isLightMode) {
                btnConcreto.style.background = "#ffffff";
                btnConcreto.style.color = "#111115";
                btnConcreto.style.borderColor = "#111115";
            } else {
                btnConcreto.style.background = "#222";
                btnConcreto.style.color = "#fff";
                btnConcreto.style.borderColor = "rgba(255,255,255,0.28)";
            }
        } else {
            btnConcreto.innerText = "MOSTRAR MAPA Y CALLES";
            if (isLightMode) {
                btnConcreto.style.background = "#111115";
                btnConcreto.style.color = "#ffffff";
                btnConcreto.style.borderColor = "#111115";
            } else {
                btnConcreto.style.background = "#fff";
                btnConcreto.style.color = "#000";
                btnConcreto.style.borderColor = "transparent";
            }
        }
    }

    function applyThemeToScene() {
        document.body.classList.toggle('light-mode', isLightMode);
        if (themeText) {
            themeText.innerText = isLightMode ? 'CAMBIAR A FONDO OSCURO' : 'CAMBIAR A FONDO CLARO';
        }

        scene.fog.color.setHex(isLightMode ? 0xf4f3ef : 0x050507);
        seamMat.color.setHex(isLightMode ? 0x111115 : 0xffffff);
        seamMat.opacity = isLightMode ? 0.15 : 0.13;

        const blendMode = isLightMode ? THREE.NormalBlending : THREE.AdditiveBlending;

        for (let key in cornerNodes) {
            const node = cornerNodes[key];
            drawCornerLabelCanvas(key);
            if (node.texture) node.texture.needsUpdate = true;
            if (node.dot) {
                node.dot.material.color.setHex(getCornerActiveColor(key));
                const baseScale = isLightMode ? 1.25 : 1.0;
                node.dot.scale.set(baseScale, baseScale, baseScale);
            }
            if (node.ring) {
                node.ring.material.color.setHex(getCornerActiveColor(key));
                node.ring.material.blending = blendMode;
                node.ring.material.needsUpdate = true;
                node.ring.userData.baseOpacity = isLightMode ? 0.65 : 0.45;
            }
        }

        const fColors = {
            vehiculos: isLightMode ? 0xd91e26 : 0xff4444,
            personas: isLightMode ? 0xd47a00 : 0xffaa00,
            desorientacion: isLightMode ? 0x762b96 : 0x9b59b6
        };
        for (let fKey in frictionRings) {
            const fRing = frictionRings[fKey];
            fRing.material.color.setHex(fColors[fKey]);
            fRing.material.blending = blendMode;
            fRing.material.needsUpdate = true;
        }

        gridDark.visible = !isLightMode;
        gridLight.visible = isLightMode;
        syncMapBlocksForMode();
        updateConcretoButtonStyles();

        [valpoThreadsGroup, bairesThreadsGroup].forEach(grp => {
            grp.children.forEach(line => {
                const cid = line.userData.cornerId;
                if (!cid) return;
                line.material.color.setHex(getCornerActiveColor(cid));
                line.material.blending = blendMode;
                line.material.needsUpdate = true;

                if (line.userData.type === 'companion_base' || line.userData.type === 'companion_pulse') {
                    line.visible = isLightMode;
                }
            });
        });

        setWaveHighlight(highlightedCornerId, highlightedBaseLine);
    }

    if (btnTheme) {
        btnTheme.addEventListener('click', (e) => {
            e.preventDefault();
            isLightMode = !isLightMode;
            applyThemeToScene();
            if (typeof renderComparator === 'function') renderComparator();
            if (typeof renderRadiografia === 'function') renderRadiografia();
        });
    }

    // =========================================================================
    // SECUENCIA CINEMÁTICA INICIAL Y CONTROL DE CÁMARA EN 3D
    // =========================================================================
    function getRestingCameraY() {
        return territoryMode === 'fusion' ? 450 : 365;
    }

    function showPostIntroUI() {
        if (skipIntroBtn) skipIntroBtn.classList.add('hidden');
        if (vizTopBar) vizTopBar.classList.remove('hidden');
        if (vizBottomNav) vizBottomNav.classList.remove('hidden');
    }

    function finishIntro(jumpCamera = true) {
        if (!isIntroPlaying) return;
        isIntroPlaying = false;

        showPostIntroUI();
        const cinematicText = document.getElementById('cinematic-text');

        if (introTimeline) introTimeline.kill();
        if (cinematicText && typeof gsap !== 'undefined') {
            gsap.to(cinematicText, { opacity: 0, y: -10, filter: 'blur(8px)', duration: 0.4, ease: "power2.out" });
        }

        if (jumpCamera && typeof gsap !== 'undefined') {
            if (camIntroTween) camIntroTween.kill();
            if (targetIntroTween) targetIntroTween.kill();
            gsap.to(camera.position, {
                x: 0, y: getRestingCameraY(), z: 860,
                duration: 1.6,
                ease: "expo.out",
                onComplete: () => { controls.enabled = true; }
            });
            gsap.to(controls.target, {
                x: 0, y: 0, z: 0,
                duration: 1.6,
                ease: "expo.out"
            });
        } else {
            if (camIntroTween) camIntroTween.kill();
            if (targetIntroTween) targetIntroTween.kill();
            controls.enabled = true;
        }
    }

    if (skipIntroBtn) {
        skipIntroBtn.addEventListener('click', (e) => {
            e.preventDefault();
            finishIntro(true);
        });
    }

    document.fonts.ready.then(() => {
        createSceneNodes();
        applyTerritoryUI();
        generateThreads(false);
        applyThemeToScene();
        animate();

        if (typeof gsap !== 'undefined') {
            const cinematicText = document.getElementById('cinematic-text');
            introTimeline = gsap.timeline({
                onComplete: () => {
                    isIntroPlaying = false;
                    showPostIntroUI();
                }
            });

            const phrases = [
                "EL FLUJO DE LA GENTE<br>ES INHERENTE,",
                "EN LAS ÁREAS PÚBLICAS SE DETERMINA<br>POR LA ARQUITECTURA,",
                "PERO LAS PERSONAS FLUYEN<br>COMO SU CONDICIÓN, LIBRES.",
                "<span class='cinematic-gradient-text'>— EXPLORA EL TEJIDO —</span>"
            ];

            phrases.forEach((html, idx) => {
                introTimeline
                    .set(cinematicText, { innerHTML: html, y: 18, scale: 0.96, filter: 'blur(8px)', opacity: 0 })
                    .to(cinematicText, {
                        opacity: 1,
                        y: 0,
                        scale: 1,
                        filter: 'blur(0px)',
                        duration: 1.6,
                        delay: idx === 0 ? 0.4 : 0.2,
                        ease: "expo.out"
                    })
                    .to(cinematicText, {
                        opacity: 0,
                        y: -14,
                        scale: 1.02,
                        filter: 'blur(6px)',
                        duration: 1.1,
                        delay: idx === 2 ? 1.8 : 1.3,
                        ease: "power2.in"
                    });
            });

            camIntroTween = gsap.to(camera.position, {
                x: 0, y: 365, z: 860,
                duration: 16,
                ease: "power2.inOut",
                onComplete: () => {
                    controls.enabled = true;
                    isIntroPlaying = false;
                    showPostIntroUI();
                }
            });
            targetIntroTween = gsap.to(controls.target, {
                x: 0, y: 0, z: 0,
                duration: 16,
                ease: "power2.inOut"
            });
        } else {
            camera.position.set(0, 365, 860);
            controls.target.set(0, 0, 0);
            controls.enabled = true;
            isIntroPlaying = false;
            showPostIntroUI();
        }
    });

    // --- POSICIONAMIENTO INTELIGENTE DEL TOOLTIP (SIN TAPAR LA GUÍA SI ESTÁ ABIERTA) ---
    container.addEventListener('mousemove', (event) => {
        mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
        mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;

        const ttW = tooltip.offsetWidth || 350;
        const ttH = tooltip.offsetHeight || 260;
        const guideOpen = waveGuidePopup && waveGuidePopup.classList.contains('visible');
        const rightMargin = (guideOpen && event.clientY < 370) ? 395 : 22;

        const maxLeft = Math.max(365, window.innerWidth - ttW - rightMargin);
        const maxTop = window.innerHeight - ttH - 22;
        tooltip.style.left = Math.max(12, Math.min(event.clientX + 16, maxLeft)) + 'px';
        tooltip.style.top = Math.max(12, Math.min(event.clientY + 16, maxTop)) + 'px';
    });

    // Los vuelos de cámara funcionan SIEMPRE (con o sin mapa encendido)
    function focusCameraOn(x, z, type = 'normal') {
        if (typeof gsap === 'undefined') return;

        finishIntro(false);
        gsap.killTweensOf(camera.position);
        gsap.killTweensOf(controls.target);
        gsap.killTweensOf(mainGroup.rotation);
        controls.enabled = false;

        gsap.to(mainGroup.rotation, { y: 0, duration: 1.4, ease: "power3.out" });

        if (type === 'scenario') {
            const tlCam = gsap.timeline({ onComplete: () => { controls.enabled = true; } });
            tlCam.to(camera.position, { x: x, y: 580, z: z + 35, duration: 1.4, ease: "power3.out" })
                 .to(camera.position, { x: x + 190, y: 175, z: z + 205, duration: 2.2, ease: "power2.inOut", delay: 0.4 });

            const tlTarget = gsap.timeline();
            tlTarget.to(controls.target, { x: x, y: 0, z: z, duration: 1.4, ease: "power3.out" })
                    .to(controls.target, { x: x, y: 0, z: z, duration: 2.2, ease: "power2.inOut", delay: 0.4 });
        } else {
            gsap.to(controls.target, { x: x, y: 0, z: z, duration: 1.4, ease: "power3.out" });
            gsap.to(camera.position, {
                x: x + 210, y: 215, z: z + 215,
                duration: 1.4,
                ease: "power3.out",
                onComplete: () => { controls.enabled = true; }
            });
        }
    }

    function resetCamera() {
        if (typeof gsap === 'undefined') return;

        finishIntro(false);
        gsap.killTweensOf(camera.position);
        gsap.killTweensOf(controls.target);
        controls.enabled = false;

        gsap.to(controls.target, { x: 0, y: 0, z: 0, duration: 1.5, ease: "power3.inOut" });
        gsap.to(camera.position, {
            x: 0, y: getRestingCameraY(), z: 860,
            duration: 1.5,
            ease: "power3.inOut",
            onComplete: () => { controls.enabled = true; }
        });
    }

    // =========================================================================
    // GIRO FÍSICO DE 180° Y MODO FUSIÓN
    // =========================================================================
    function switchTerritoryMode(newMode) {
        if (isIntroPlaying || newMode === territoryMode) return;

        const prevMode = territoryMode;
        territoryMode = newMode;
        hoveredTarget = null;
        tooltip.classList.remove('visible');

        applyTerritoryUI();

        if (prevMode === 'fusion' || newMode === 'fusion' || activeScenario || frictions.vehiculos || frictions.personas || frictions.desorientacion) {
            generateThreads(false);
            [valpoThreadsGroup, bairesThreadsGroup].forEach(grp => {
                grp.children.forEach(line => {
                    if (line.userData.type === 'base') {
                        line.userData.currentPoint = line.userData.totalPoints;
                        line.geometry.setDrawRange(0, line.userData.totalPoints);
                    }
                });
            });
        } else {
            setWaveHighlight(null, null);
        }

        if (typeof gsap !== 'undefined') {
            gsap.killTweensOf(flipGroup.rotation);
            gsap.killTweensOf(bairesSideGroup.rotation);
            gsap.killTweensOf(camera.position);
            gsap.killTweensOf(controls.target);
            gsap.killTweensOf(mainGroup.rotation);

            isFlipping = true;
            controls.enabled = false;
            gsap.to(mainGroup.rotation, { y: 0, duration: 1.4, ease: "power3.inOut" });
            gsap.fromTo(labelsGroup.position, { y: -8 }, { y: 0, duration: 1.2, ease: "expo.out" });

            if (prevMode === 'valpo' && newMode === 'baires') {
                bairesSideGroup.rotation.x = Math.PI;
                gsap.to(flipGroup.rotation, { x: Math.PI, duration: 1.6, ease: "power3.inOut" });
            } else if (prevMode === 'baires' && newMode === 'valpo') {
                bairesSideGroup.rotation.x = Math.PI;
                gsap.to(flipGroup.rotation, { x: 0, duration: 1.6, ease: "power3.inOut" });
            } else if (prevMode === 'valpo' && newMode === 'fusion') {
                gsap.to(flipGroup.rotation, { x: 0, duration: 1.4, ease: "power3.inOut" });
                gsap.to(bairesSideGroup.rotation, { x: 0, duration: 1.5, ease: "expo.inOut" });
            } else if (prevMode === 'fusion' && newMode === 'valpo') {
                gsap.to(flipGroup.rotation, { x: 0, duration: 1.4, ease: "power3.inOut" });
                gsap.to(bairesSideGroup.rotation, { x: Math.PI, duration: 1.5, ease: "expo.inOut" });
            } else if (prevMode === 'baires' && newMode === 'fusion') {
                gsap.to(flipGroup.rotation, { x: 0, duration: 1.5, ease: "expo.inOut" });
                gsap.to(bairesSideGroup.rotation, {
                    x: Math.PI * 2,
                    duration: 1.5,
                    ease: "expo.inOut",
                    onComplete: () => { bairesSideGroup.rotation.x = 0; }
                });
            } else if (prevMode === 'fusion' && newMode === 'baires') {
                bairesSideGroup.rotation.x = Math.PI * 2;
                gsap.to(flipGroup.rotation, { x: Math.PI, duration: 1.5, ease: "expo.inOut" });
                gsap.to(bairesSideGroup.rotation, { x: Math.PI, duration: 1.5, ease: "expo.inOut" });
            }

            if (activeScenario) {
                isFlipping = false;
                const s = DATASETS[territoryMode].scenarios[activeScenario];
                focusCameraOn(s.x, s.z, 'scenario');
            } else {
                gsap.to(controls.target, { x: 0, y: 0, z: 0, duration: 1.6, ease: "power3.inOut" });
                const tlFlipCam = gsap.timeline({
                    onComplete: () => { isFlipping = false; controls.enabled = true; }
                });
                tlFlipCam
                    .to(camera.position, { x: 145, y: 240, z: 990, duration: 0.72, ease: "power2.out" })
                    .to(camera.position, { x: 0, y: getRestingCameraY(), z: 860, duration: 0.92, ease: "power3.inOut" });
            }
        }
    }

    document.querySelectorAll('.territory-btn').forEach(btn => {
        btn.addEventListener('click', function (e) {
            e.preventDefault();
            if (isIntroPlaying) return;
            if (currentMainView !== '3d' && typeof switchMainView === 'function') switchMainView('3d');
            const targetMode = this.dataset.territory;

            // Fusión requiere que ambos recorridos (arriba y abajo) con las 6 esquinas estén visibles primero
            if (targetMode === 'fusion' && territoryMode !== 'fusion' && (!showOppositeSide || activeScenario || !areAllSixCornersActive())) {
                showFusionPrereqPopup();
                return;
            }

            closeFusionPrereqPopup();
            switchTerritoryMode(targetMode);
        });
    });

    if (btnMirrorSide) {
        btnMirrorSide.addEventListener('click', (e) => {
            e.preventDefault();
            if (isIntroPlaying) return;
            if (currentMainView !== '3d' && typeof switchMainView === 'function') switchMainView('3d');

            if (territoryMode === 'fusion') {
                fusionSplitVisual = !fusionSplitVisual;
                updateHemisphereVisibility();
                setWaveHighlight(highlightedCornerId, highlightedBaseLine);
            } else {
                // Si había un recorrido individual o esquinas apagadas y pulsan "Ver ambos", encendemos las 6 esquinas de ambos países
                if (activeScenario || !areAllSixCornersActive()) {
                    activeScenario = null;
                    document.querySelectorAll('.scenario-btn').forEach(b => b.classList.remove('active'));
                    for (let k in activeCorners) {
                        activeCorners[k] = true;
                        cornerNodes[k].sprite.visible = true;
                        cornerNodes[k].dot.visible = true;
                        cornerNodes[k].vAnchor.visible = true;
                        cornerNodes[k].bAnchor.visible = true;
                        cornerNodes[k].ring.visible = true;
                    }
                    document.querySelectorAll('.corner-btn').forEach(b => b.classList.add('active'));
                    showOppositeSide = true;
                    closeFusionPrereqPopup();
                    generateThreads(true);
                    resetCamera();
                } else {
                    showOppositeSide = !showOppositeSide;
                    if (showOppositeSide) closeFusionPrereqPopup();
                    generateThreads(false);
                    [valpoThreadsGroup, bairesThreadsGroup].forEach(grp => {
                        grp.children.forEach(line => {
                            if (line.userData.type === 'base') {
                                line.userData.currentPoint = line.userData.totalPoints;
                                line.geometry.setDrawRange(0, line.userData.totalPoints);
                            }
                        });
                    });
                }
            }
        });
    }

    // =========================================================================
    // BUCLE PRINCIPAL DE ANIMACIÓN Y DETECCIÓN DE CURSOR
    // =========================================================================
    function animate() {
        requestAnimationFrame(animate);

        const elapsed = clock.getElapsedTime();

        if (!hoveredTarget && !isFlipping && !activeScenario) {
            mainGroup.rotation.y += 0.00072;
        }

        for (let key in cornerNodes) {
            const node = cornerNodes[key];
            if (node.sprite && node.sprite.visible) {
                node.sprite.position.y = node.sprite.userData.baseY + Math.sin(elapsed * 2 + node.sprite.userData.phase) * 2.5;
            }
            if (node.ring && node.ring.visible) {
                const s = 1 + Math.sin(elapsed * 2.4 + node.ring.userData.phase) * 0.22;
                node.ring.scale.set(s, s, 1);
                node.ring.material.opacity = node.ring.userData.baseOpacity * (0.75 + Math.sin(elapsed * 2.4 + node.ring.userData.phase) * 0.25);
            }
        }

        for (let fKey in frictionRings) {
            const fRing = frictionRings[fKey];
            if (fRing.visible) {
                const fRadius = DATASETS[territoryMode].frictions[fKey].r;
                const pulse = fRadius * (1 + Math.sin(elapsed * 3) * 0.04);
                fRing.scale.set(pulse, pulse, 1);
            }
        }

        raycaster.setFromCamera(mouse, camera);

        let detectedHit = null;
        let detectedWave = null;

        if (controls.enabled && !isIntroPlaying && !isFlipping) {
            const nodeIntersects = raycaster.intersectObjects(hitboxes);
            for (let i = 0; i < nodeIntersects.length; i++) {
                const candidate = nodeIntersects[i].object;
                const ud = candidate.userData;
                if (ud.type === 'map') continue;

                let isActive = false;
                if (ud.type === 'corner') isActive = activeCorners[ud.id];
                else if (ud.type === 'friction') isActive = frictions[ud.id];
                else if (ud.type === 'scenario') isActive = (activeScenario === ud.id);

                if (isActive) {
                    detectedHit = candidate;
                    break;
                }
            }

            if (!detectedHit && baseLines.length > 0) {
                const visibleLines = baseLines.filter(l => l.userData.sideGroup && l.userData.sideGroup.visible);
                if (visibleLines.length > 0) {
                    const waveIntersects = raycaster.intersectObjects(visibleLines);
                    if (waveIntersects.length > 0) {
                        detectedWave = waveIntersects[0].object;
                    }
                }
            }
        }

        const defaultDotScale = isLightMode ? 1.25 : 1.0;

        if (detectedHit) {
            const ud = detectedHit.userData;

            if (hoveredTarget !== detectedHit) {
                if (hoveredTarget && hoveredTarget.userData && hoveredTarget.userData.dotMesh) {
                    gsap.to(hoveredTarget.userData.dotMesh.scale, { x: defaultDotScale, y: defaultDotScale, z: defaultDotScale, duration: 0.3, ease: "power2.out" });
                }

                hoveredTarget = detectedHit;
                container.style.cursor = 'pointer';

                if (ud.type === 'corner' && ud.dotMesh) {
                    gsap.to(ud.dotMesh.scale, { x: 2.8, y: 2.8, z: 2.8, duration: 0.35, ease: "back.out(2)" });
                }

                if (ud.type === 'corner') {
                    setWaveHighlight(ud.id, null);
                    renderCornerTooltip(ud.id, 'corner', null, null);
                } else {
                    setWaveHighlight(null, null);
                    renderSpecialTooltip(ud);
                }
            }
        } else if (detectedWave) {
            const ud = detectedWave.userData;
            container.style.cursor = 'pointer';

            if (hoveredTarget !== detectedWave) {
                if (hoveredTarget && hoveredTarget.userData && hoveredTarget.userData.dotMesh) {
                    gsap.to(hoveredTarget.userData.dotMesh.scale, { x: defaultDotScale, y: defaultDotScale, z: defaultDotScale, duration: 0.3, ease: "power2.out" });
                }
                hoveredTarget = detectedWave;

                if (territoryMode === 'fusion' || ud.city === territoryMode) {
                    const originNode = cornerNodes[ud.cornerId];
                    if (originNode && originNode.dot) {
                        gsap.to(originNode.dot.scale, { x: 2.2, y: 2.2, z: 2.2, duration: 0.3, ease: "power2.out" });
                    }
                }

                setWaveHighlight(ud.cornerId, detectedWave);

                // Si el usuario seleccionó un Recorrido común, al pasar por sus ondas también ve la explicación de ese recorrido
                if (activeScenario) {
                    renderSpecialTooltip({ type: 'scenario', id: activeScenario });
                } else {
                    renderCornerTooltip(ud.cornerId, 'wave', ud.targetCornerId, ud.city);
                }
            }
        } else {
            if (hoveredTarget) {
                for (let k in cornerNodes) {
                    gsap.to(cornerNodes[k].dot.scale, { x: defaultDotScale, y: defaultDotScale, z: defaultDotScale, duration: 0.3, ease: "power2.out" });
                }
                hoveredTarget = null;
                setWaveHighlight(null, null);
                container.style.cursor = 'default';
                tooltip.classList.remove('visible');
            }
        }

        const pulseSpan = isLightMode ? 24 : 16;
        [
            { side: valpoSideGroup, grp: valpoThreadsGroup },
            { side: bairesSideGroup, grp: bairesThreadsGroup }
        ].forEach(({ side, grp }) => {
            if (!side.visible) return;
            grp.children.forEach(line => {
                if (line.userData.type === 'base') {
                    if (line.userData.currentPoint < line.userData.totalPoints) {
                        line.userData.currentPoint += (line.userData.speed * globalSpeed);
                    }
                    line.geometry.setDrawRange(0, Math.floor(line.userData.currentPoint));
                } else if (line.userData.type === 'pulse') {
                    line.userData.currentPoint += (line.userData.speed * globalSpeed);
                    if (line.userData.currentPoint > line.userData.totalPoints + pulseSpan + 6) {
                        line.userData.currentPoint = 0;
                    }
                    let start = Math.floor(line.userData.currentPoint - pulseSpan);
                    let count = pulseSpan;
                    if (start < 0) { count += start; start = 0; }
                    line.geometry.setDrawRange(Math.max(0, start), Math.max(0, count));
                }
            });
        });

        if (controls.enabled) {
            controls.update();
        } else {
            camera.lookAt(controls.target);
        }
        renderer.render(scene, camera);
    }

    // =========================================================================
    // INTERACCIONES DE BOTONES DEL MENÚ IZQUIERDO
    // =========================================================================
    function toggleFrictionRing(fId, active) {
        const ring = frictionRings[fId];
        if (!ring || typeof gsap === 'undefined') return;
        gsap.killTweensOf(ring.material);
        if (active) {
            ring.visible = true;
            gsap.to(ring.material, { opacity: isLightMode ? 0.65 : 0.45, duration: 0.5, ease: "power2.out" });
        } else {
            gsap.to(ring.material, {
                opacity: 0,
                duration: 0.35,
                ease: "power2.in",
                onComplete: () => { ring.visible = false; }
            });
        }
    }

    document.querySelectorAll('.corner-btn').forEach(btn => {
        btn.addEventListener('mouseenter', function () {
            if (isIntroPlaying || !controls.enabled) return;
            const id = this.dataset.corner;
            if (activeCorners[id]) {
                setWaveHighlight(id, null);
            }
        });
        btn.addEventListener('mouseleave', function () {
            if (isIntroPlaying || !controls.enabled) return;
            if (!hoveredTarget) {
                setWaveHighlight(null, null);
            }
        });
    });

    document.querySelectorAll('.corner-btn, .friction-btn').forEach(btn => {
        btn.addEventListener('click', function (e) {
            e.preventDefault();
            if (isIntroPlaying) return;
            if (currentMainView !== '3d' && typeof switchMainView === 'function') switchMainView('3d');

            this.classList.toggle('active');
            const isActivating = this.classList.contains('active');
            let focusX = 0, focusZ = 0;

            if (activeScenario) {
                activeScenario = null;
                document.querySelectorAll('.scenario-btn').forEach(b => b.classList.remove('active'));
            }

            if (this.dataset.corner) {
                const id = this.dataset.corner;
                activeCorners[id] = isActivating;
                cornerNodes[id].sprite.visible = isActivating;
                cornerNodes[id].dot.visible = isActivating;
                cornerNodes[id].vAnchor.visible = isActivating;
                cornerNodes[id].bAnchor.visible = isActivating;
                cornerNodes[id].ring.visible = isActivating;
                focusX = cornerGeometry[id].x;
                focusZ = cornerGeometry[id].z;
            }

            if (this.dataset.friction) {
                const fId = this.dataset.friction;
                frictions[fId] = isActivating;
                toggleFrictionRing(fId, isActivating);
                const fZone = DATASETS[territoryMode].frictions[fId];
                focusX = fZone.x;
                focusZ = fZone.z;
            }

            generateThreads(true);
            if (isActivating) {
                focusCameraOn(focusX, focusZ, 'normal');
            } else {
                resetCamera();
            }
        });
    });

    document.querySelectorAll('.scenario-btn').forEach(btn => {
        btn.addEventListener('click', function (e) {
            e.preventDefault();
            if (isIntroPlaying) return;
            if (currentMainView !== '3d' && typeof switchMainView === 'function') switchMainView('3d');

            const wasActive = this.classList.contains('active');

            document.querySelectorAll('.corner-btn, .friction-btn, .scenario-btn').forEach(b => b.classList.remove('active'));
            for (let key in frictions) {
                frictions[key] = false;
                toggleFrictionRing(key, false);
            }

            if (wasActive) {
                activeScenario = null;
                for (let key in activeCorners) {
                    activeCorners[key] = true;
                    cornerNodes[key].sprite.visible = true;
                    cornerNodes[key].dot.visible = true;
                    cornerNodes[key].vAnchor.visible = true;
                    cornerNodes[key].bAnchor.visible = true;
                    cornerNodes[key].ring.visible = true;
                }
                document.querySelectorAll('.corner-btn').forEach(b => b.classList.add('active'));
                resetCamera();
            } else {
                for (let key in activeCorners) {
                    activeCorners[key] = false;
                    cornerNodes[key].sprite.visible = false;
                    cornerNodes[key].dot.visible = false;
                    cornerNodes[key].vAnchor.visible = false;
                    cornerNodes[key].bAnchor.visible = false;
                    cornerNodes[key].ring.visible = false;
                }

                this.classList.add('active');
                const id = this.dataset.scenario;
                activeScenario = id;
                const s = DATASETS[territoryMode].scenarios[id];

                s.corners.forEach(cid => {
                    activeCorners[cid] = true;
                    cornerNodes[cid].sprite.visible = true;
                    cornerNodes[cid].dot.visible = true;
                    cornerNodes[cid].vAnchor.visible = true;
                    cornerNodes[cid].bAnchor.visible = true;
                    cornerNodes[cid].ring.visible = true;
                    const cBtn = document.querySelector(`[data-corner="${cid}"]`);
                    if (cBtn) cBtn.classList.add('active');
                });

                focusCameraOn(s.x, s.z, 'scenario');
            }

            generateThreads(true);
        });
    });

    // Botón superior para Ocultar o Mostrar el Mapa (sin aplanar la perspectiva de las alturas)
    btnConcreto.addEventListener('click', (e) => {
        e.preventDefault();
        if (isIntroPlaying) return;
        if (currentMainView !== '3d' && typeof switchMainView === 'function') switchMainView('3d');
        isAbstract = !isAbstract;

        gsap.killTweensOf(concretoGroup.position);
        gsap.killTweensOf([cadMatValpo, cadSubMatValpo, cadMatBaires, cadSubMatBaires]);

        updateConcretoButtonStyles();
        syncMapBlocksForMode();
        updateHemisphereVisibility();

        const mainOp = isLightMode ? 0.85 : 0.78;
        const subOp = isLightMode ? 0.42 : 0.35;
        const lblOp = isLightMode ? 0.90 : 0.85;

        if (typeof gsap !== 'undefined') {
            if (!isAbstract) {
                concretoGroup.visible = true;
                gsap.fromTo(concretoGroup.position, { y: -24 }, { y: 0, duration: 1.1, ease: "expo.out" });

                const fMult = territoryMode === 'fusion' ? 0.70 : 1.0;
                gsap.to(cadMatValpo, { opacity: mainOp * fMult, duration: 1.0, ease: "power2.out" });
                gsap.to(cadSubMatValpo, { opacity: subOp * fMult, duration: 1.0, ease: "power2.out" });
                gsap.to(cadMatBaires, { opacity: mainOp * (territoryMode === 'fusion' ? 0.80 : 1.0), duration: 1.0, ease: "power2.out" });
                gsap.to(cadSubMatBaires, { opacity: subOp * (territoryMode === 'fusion' ? 0.80 : 1.0), duration: 1.0, ease: "power2.out" });

                mapLabelPlanesValpo.forEach(m => gsap.to(m.material, { opacity: territoryMode === 'fusion' ? lblOp * 0.62 : lblOp, duration: 1.0 }));
                mapLabelPlanesBaires.forEach(m => gsap.to(m.material, { opacity: territoryMode === 'fusion' ? lblOp * 0.82 : lblOp, duration: 1.0 }));
            } else {
                gsap.to(concretoGroup.position, { y: -24, duration: 0.8, ease: "power2.in" });
                mapLabelPlanesValpo.forEach(m => gsap.to(m.material, { opacity: 0, duration: 0.65 }));
                mapLabelPlanesBaires.forEach(m => gsap.to(m.material, { opacity: 0, duration: 0.65 }));
                gsap.to([cadMatValpo, cadSubMatValpo, cadMatBaires, cadSubMatBaires], {
                    opacity: 0,
                    duration: 0.75,
                    onComplete: () => { concretoGroup.visible = false; }
                });
            }
        }
    });

    // =========================================================================
    // SECCIONES INTERACTIVAS 02 (COMPARADOR CON ANIMACIONES) Y 03 (ESQUINAS Y ENCUESTAS)
    // =========================================================================
    const CORNER_ANALYTICS = {
        valpo: {
            1: { id: 1, city: 'valpo', cityLabel: 'Valparaíso', short: 'Calle Blanco', rankTitle: 'Calle Blanco (Paraderos) · Esquina 1', total: 2650, min: 100, flow: 26.5, pause: 7.1, jaywalk: 19, veh: 16.0, waitMax: 8, note: 'Mayor volumen total en Chile; paradero principal de micros.' },
            2: { id: 2, city: 'valpo', cityLabel: 'Valparaíso', short: 'Salida Metro Puerto', rankTitle: 'Salida Metro Puerto · Esquina 2', total: 2350, min: 89, flow: 26.4, pause: 9.0, jaywalk: 27, veh: 14.2, waitMax: 0, note: 'Descarga en pulsos cada vez que llega un tren a Estación Puerto.' },
            3: { id: 3, city: 'valpo', cityLabel: 'Valparaíso', short: 'Cochrane Norte', rankTitle: 'Cochrane Norte (Locales) · Esquina 3', total: 1953, min: 90, flow: 21.7, pause: 11.1, jaywalk: 43, veh: 11.1, waitMax: 19, note: 'Mayor detención en Sotomayor: hasta 19 esperando locomoción.' },
            4: { id: 4, city: 'valpo', cityLabel: 'Valparaíso', short: 'Cochrane Sur', rankTitle: 'Cochrane Sur (Cruce) · Esquina 4', total: 1800, min: 90, flow: 20.0, pause: 9.1, jaywalk: 56, veh: 9.5, waitMax: 13, note: 'Récord absoluto de cruce fuera del paso de cebra (56%).' },
            5: { id: 5, city: 'valpo', cityLabel: 'Valparaíso', short: 'Calle Prat', rankTitle: 'Calle Prat (Bancos) · Esquina 5', total: 1872, min: 80, flow: 23.4, pause: 5.1, jaywalk: 44, veh: 10.1, waitMax: 0, note: 'Eje financiero y de trámites; paso directo casi sin pausa.' },
            6: { id: 6, city: 'valpo', cityLabel: 'Valparaíso', short: 'Edificio Armada', rankTitle: 'Edificio Armada · Esquina 6', total: 1674, min: 90, flow: 18.6, pause: 5.4, jaywalk: 49, veh: 8.4, waitMax: 0, note: 'Explanada abierta frente a la Armada; 49% corta en diagonal.' }
        },
        baires: {
            1: { id: 1, city: 'baires', cityLabel: 'Buenos Aires', short: 'Calle Balcarce', rankTitle: 'Calle Balcarce (Casa Rosada) · Esquina 1', total: 625, min: 40, flow: 15.6, pause: 7.9, jaywalk: 16, veh: 6.2, waitMax: 0, note: 'Borde sur de Casa Rosada; cruce más ordenado del estudio (16%).' },
            2: { id: 2, city: 'baires', cityLabel: 'Buenos Aires', short: 'Banco Nación', rankTitle: 'Banco Nación (Paraderos) · Esquina 2', total: 598, min: 40, flow: 15.0, pause: 22.9, jaywalk: 17, veh: 8.4, waitMax: 7, note: 'Alta espera por semáforos largos y colectivos en Av. Rivadavia.' },
            3: { id: 3, city: 'baires', cityLabel: 'Buenos Aires', short: 'Calle Reconquista', rankTitle: 'Calle Reconquista (Oficinas) · Esquina 3', total: 1235, min: 40, flow: 30.9, pause: 13.0, jaywalk: 20, veh: 13.4, waitMax: 10, note: 'Récord de ritmo de ambos países: 30,9 personas por minuto.' },
            4: { id: 4, city: 'baires', cityLabel: 'Buenos Aires', short: 'Calle Defensa', rankTitle: 'Calle Defensa (Sur) · Esquina 4', total: 389, min: 30, flow: 13.0, pause: 9.5, jaywalk: 23, veh: 13.0, waitMax: 14, note: 'Salida hacia San Telmo con hasta 14 personas esperando bus.' },
            5: { id: 5, city: 'baires', cityLabel: 'Buenos Aires', short: 'Bolívar Sur', rankTitle: 'Calle Bolívar (Cabildo) · Esquina 5', total: 505, min: 30, flow: 16.8, pause: 6.5, jaywalk: 24, veh: 16.8, waitMax: 0, note: 'Junto al Cabildo; mayor tráfico vehicular y cruce libre de Bs. As.' },
            6: { id: 6, city: 'baires', cityLabel: 'Buenos Aires', short: 'Catedral y Subte', rankTitle: 'Catedral y Salida Subte · Esquina 6', total: 287, min: 30, flow: 9.6, pause: 26.1, jaywalk: 18, veh: 9.5, waitMax: 0, note: 'Récord de detención (26,1%) por grupos turísticos y salidas de Subte.' }
        }
    };

    function fmtDec(val) {
        return Number(val).toFixed(1).replace('.', ',');
    }

    function syncResetButtonVisibility() {
        if (!btnResetView) return;
        const allCornersOn = areAllSixCornersActive();
        const anyFrictionOn = frictions.vehiculos || frictions.personas || frictions.desorientacion;
        const isModified = !allCornersOn || anyFrictionOn || Boolean(activeScenario) || showOppositeSide || isAbstract || territoryMode !== 'valpo';
        btnResetView.classList.toggle('hidden', !isModified);
    }

    function resetAllToDefault() {
        if (isIntroPlaying) finishIntro(false);
        closeFusionPrereqPopup();
        closeWaveGuide();

        if (currentMainView !== '3d') {
            switchMainView('3d');
        }

        activeScenario = null;
        showOppositeSide = false;
        fusionSplitVisual = false;

        for (let k in frictions) {
            frictions[k] = false;
            toggleFrictionRing(k, false);
        }
        document.querySelectorAll('.friction-btn, .scenario-btn').forEach(b => b.classList.remove('active'));

        for (let k in activeCorners) {
            activeCorners[k] = true;
            if (cornerNodes[k]) {
                cornerNodes[k].sprite.visible = true;
                cornerNodes[k].dot.visible = true;
                cornerNodes[k].vAnchor.visible = true;
                cornerNodes[k].bAnchor.visible = true;
                cornerNodes[k].ring.visible = true;
            }
        }
        document.querySelectorAll('.corner-btn').forEach(b => b.classList.add('active'));

        if (isAbstract) {
            isAbstract = false;
            concretoGroup.visible = true;
            concretoGroup.position.y = 0;
            updateConcretoButtonStyles();
        }

        if (territoryMode !== 'valpo') {
            switchTerritoryMode('valpo');
            generateThreads(true);
        } else {
            applyTerritoryUI();
            generateThreads(true);
            resetCamera();
        }
    }

    if (btnResetView) {
        btnResetView.addEventListener('click', (e) => {
            e.preventDefault();
            resetAllToDefault();
        });
    }

    function setExactCornersAndFrictions(cornerList, frictionList) {
        activeScenario = null;
        document.querySelectorAll('.scenario-btn').forEach(b => b.classList.remove('active'));

        for (let k in activeCorners) {
            const on = cornerList.includes(Number(k));
            activeCorners[k] = on;
            if (cornerNodes[k]) {
                cornerNodes[k].sprite.visible = on;
                cornerNodes[k].dot.visible = on;
                cornerNodes[k].vAnchor.visible = on;
                cornerNodes[k].bAnchor.visible = on;
                cornerNodes[k].ring.visible = on;
            }
        }
        document.querySelectorAll('.corner-btn').forEach(b => {
            b.classList.toggle('active', activeCorners[b.dataset.corner]);
        });

        for (let fKey in frictions) {
            const fOn = frictionList.includes(fKey);
            frictions[fKey] = fOn;
            toggleFrictionRing(fKey, fOn);
        }
        document.querySelectorAll('.friction-btn').forEach(b => {
            b.classList.toggle('active', frictions[b.dataset.friction]);
        });
    }

    // --- ANIMACIÓN SUAVE DE BARRAS DE ENCUESTAS ---
    function animateSurveyBars() {
        if (typeof gsap === 'undefined' || !sectionRadiografia) return;
        const bars = sectionRadiografia.querySelectorAll('.rsk-bar-cl, .rsk-bar-ar, .rsc-dual-track i');
        gsap.killTweensOf(bars);
        gsap.fromTo(bars,
            { scaleX: 0, transformOrigin: 'left center' },
            { scaleX: 1, duration: 0.85, stagger: 0.03, ease: 'expo.out' }
        );
    }

    // --- NAVEGACIÓN ENTRE LAS 3 SECCIONES ABAJO A LA IZQUIERDA ---
    function switchMainView(viewName) {
        if (isIntroPlaying) finishIntro(true);
        currentMainView = viewName;

        document.querySelectorAll('.viz-tab').forEach(tab => {
            const isTarget = tab.dataset.view === viewName;
            tab.classList.toggle('active', isTarget);
            tab.setAttribute('aria-selected', isTarget ? 'true' : 'false');
        });

        if (sectionComparador) sectionComparador.classList.toggle('hidden', viewName !== 'comparador');
        if (sectionRadiografia) sectionRadiografia.classList.toggle('hidden', viewName !== 'radiografia');

        const in3D = viewName === '3d';
        if (liveInsightCard) liveInsightCard.classList.toggle('panel-hidden', !in3D);
        if (landingLinkBottom) landingLinkBottom.classList.toggle('panel-hidden', !in3D);

        if (!in3D) {
            hoveredTarget = null;
            tooltip.classList.remove('visible');
            closeWaveGuide();
            closeFusionPrereqPopup();
            controls.enabled = false;
            if (viewName === 'comparador') renderComparator(true);
            if (viewName === 'radiografia') {
                renderRadiografia(true);
                animateSurveyBars();
            }
        } else {
            controls.enabled = !isIntroPlaying && !isFlipping;
        }
    }

    document.querySelectorAll('.viz-tab').forEach(tab => {
        tab.addEventListener('click', (e) => {
            e.preventDefault();
            switchMainView(tab.dataset.view);
        });
    });

    // --- SECCIÓN 02: LÓGICA DEL COMPARADOR CARA A CARA (A vs B) ---
    const selectCompValpo = document.getElementById('select-comp-valpo');
    const selectCompBaires = document.getElementById('select-comp-baires');
    const compCardValpo = document.getElementById('comp-card-valpo');
    const compCardBaires = document.getElementById('comp-card-baires');
    const compMirrorSvg = document.getElementById('comp-mirror-svg');
    const compVerdictBadge = document.getElementById('comp-verdict-badge');
    const compButterflyRows = document.getElementById('comp-butterfly-rows');
    const compTakeawayBox = document.getElementById('comp-takeaway-box');
    const btnCompTo3D = document.getElementById('btn-comp-to-3d');

    function hexFromInt(num) {
        return '#' + num.toString(16).padStart(6, '0');
    }

    function renderComparator(animateNow = true) {
        if (!selectCompValpo || !selectCompBaires) return;
        const vId = Number(selectCompValpo.value) || 1;
        const bId = Number(selectCompBaires.value) || 1;

        document.querySelectorAll('.pair-pill').forEach(btn => {
            btn.classList.toggle('active', vId === bId && Number(btn.dataset.pair) === vId);
        });

        const v = CORNER_ANALYTICS.valpo[vId];
        const b = CORNER_ANALYTICS.baires[bId];
        const colV = hexFromInt(isLightMode ? cornerGeometry[vId].lightColor : cornerGeometry[vId].color);
        const colB = hexFromInt(isLightMode ? cornerGeometry[bId].lightColor : cornerGeometry[bId].color);

        if (compCardValpo) {
            compCardValpo.innerHTML = `
                <div class="csm-big">
                    <strong id="comp-num-v" style="color:${colV}">${fmtDec(v.flow)} pers/min</strong>
                    <span>${formatNumber(v.total)} en ${v.min} min</span>
                </div>
                <div>${v.note}</div>
            `;
        }
        if (compCardBaires) {
            compCardBaires.innerHTML = `
                <div class="csm-big">
                    <strong id="comp-num-b" style="color:${colB}">${fmtDec(b.flow)} pers/min</strong>
                    <span>${formatNumber(b.total)} en ${b.min} min</span>
                </div>
                <div>${b.note}</div>
            `;
        }

        // Firma de onda animada en espejo (con pulsos continuos como en el 3D)
        if (compMirrorSvg) {
            const axisCol = isLightMode ? 'rgba(17,17,21,0.22)' : 'rgba(255,255,255,0.22)';
            const labelCol = isLightMode ? '#444450' : '#bbbbca';
            const strandsV = Math.max(3, Math.round(v.flow / 4.2));
            const strandsB = Math.max(3, Math.round(b.flow / 4.2));
            let paths = `<line x1="18" y1="85" x2="302" y2="85" stroke="${axisCol}" stroke-dasharray="4 4" stroke-width="1.5"/>`;
            paths += `<text x="22" y="18" fill="${labelCol}" font-size="9" font-weight="800">VALPO ↑ (${fmtDec(v.flow)}/min)</text>`;
            paths += `<text x="22" y="162" fill="${labelCol}" font-size="9" font-weight="800">BS. AS. ↓ (${fmtDec(b.flow)}/min)</text>`;

            for (let i = 0; i < strandsV; i++) {
                const peak = 26 + (v.flow / 32) * 42 + (i - strandsV / 2) * 4.2;
                const wobble = (v.jaywalk / 56) * 18 * ((i % 2 === 0) ? 1 : -1);
                const d = `M 28 85 C ${105 + wobble} ${85 - peak}, ${215 - wobble} ${85 - peak}, 292 85`;
                paths += `<path class="comp-arc-v" d="${d}" fill="none" stroke="${colV}" stroke-width="1.6" stroke-opacity="0.32"/>`;
                paths += `<path class="comp-arc-v svg-wave-pulse delay-${i % 3}" d="${d}" fill="none" stroke="${colV}" stroke-width="2.4" stroke-linecap="round"/>`;
            }
            for (let i = 0; i < strandsB; i++) {
                const peak = 24 + (b.flow / 32) * 42 + (i - strandsB / 2) * 4.2;
                const wobble = (b.jaywalk / 56) * 18 * ((i % 2 === 0) ? -1 : 1);
                const d = `M 28 85 C ${105 + wobble} ${85 + peak}, ${215 - wobble} ${85 + peak}, 292 85`;
                paths += `<path class="comp-arc-b" d="${d}" fill="none" stroke="${colB}" stroke-width="1.6" stroke-opacity="0.32"/>`;
                paths += `<path class="comp-arc-b svg-wave-pulse delay-${(i + 1) % 3}" d="${d}" fill="none" stroke="${colB}" stroke-width="2.4" stroke-linecap="round"/>`;
            }
            paths += `<circle cx="28" cy="85" r="5" fill="${colV}"/><circle cx="292" cy="85" r="5" fill="${colB}"/>`;
            compMirrorSvg.innerHTML = paths;
        }

        if (compVerdictBadge) {
            const ratio = v.flow >= b.flow
                ? `Valpo +${Math.round(((v.flow - b.flow) / b.flow) * 100)}% ritmo`
                : `Bs. As. +${Math.round(((b.flow - v.flow) / v.flow) * 100)}% ritmo`;
            compVerdictBadge.innerText = Math.abs(v.flow - b.flow) < 1.2 ? 'Ritmo casi idéntico' : ratio;
        }

        if (compButterflyRows) {
            const metrics = [
                { name: 'Flujo (personas / min)', vVal: v.flow, bVal: b.flow, max: 32, fmt: x => fmtDec(x) + '/m' },
                { name: 'Cruza por la calle (%)', vVal: v.jaywalk, bVal: b.jaywalk, max: 60, fmt: x => x + '%' },
                { name: 'Personas que frenan (%)', vVal: v.pause, bVal: b.pause, max: 30, fmt: x => fmtDec(x) + '%' },
                { name: 'Tráfico (autos / min)', vVal: v.veh, bVal: b.veh, max: 18, fmt: x => fmtDec(x) + '/m' },
                { name: 'Espera máx. paradero', vVal: v.waitMax, bVal: b.waitMax, max: 20, fmt: x => x > 0 ? x + ' pers.' : 'Sin paradero' }
            ];

            compButterflyRows.innerHTML = metrics.map(m => {
                const wL = Math.min(100, Math.max(3, (m.vVal / m.max) * 100));
                const wR = Math.min(100, Math.max(3, (m.bVal / m.max) * 100));
                return `
                    <div class="bf-row">
                        <div class="bf-val-left">${m.fmt(m.vVal)}</div>
                        <div class="bf-track-left"><div class="bf-fill bf-fill-l" style="width:${wL}%; background:${colV}"></div></div>
                        <div class="bf-metric-name">${m.name}</div>
                        <div class="bf-track-right"><div class="bf-fill bf-fill-r" style="width:${wR}%; background:${colB}"></div></div>
                        <div class="bf-val-right">${m.fmt(m.bVal)}</div>
                    </div>
                `;
            }).join('');
        }

        if (compTakeawayBox) {
            const fasterCity = v.flow >= b.flow ? `${v.short} (Valparaíso, ${fmtDec(v.flow)}/min)` : `${b.short} (Buenos Aires, ${fmtDec(b.flow)}/min)`;
            const riskDiff = v.jaywalk - b.jaywalk;
            const riskPhrase = riskDiff > 8
                ? `En ${v.short} el cruce fuera del paso de cebra es mucho más alto (${v.jaywalk}% frente a ${b.jaywalk}% en ${b.short}).`
                : riskDiff < -5
                    ? `En este cruce específico, ${b.short} supera levemente el cruce informal (${b.jaywalk}% vs ${v.jaywalk}%).`
                    : `Ambas esquinas muestran una proporción cercana de cruces fuera del paso (${v.jaywalk}% vs ${b.jaywalk}%).`;
            const pausePhrase = Math.abs(v.pause - b.pause) >= 7
                ? (b.pause > v.pause
                    ? ` Además, en Buenos Aires se detiene una proporción mucho mayor de personas (${fmtDec(b.pause)}% vs ${fmtDec(v.pause)}%).`
                    : ` Además, en Valparaíso frena más gente en la vereda (${fmtDec(v.pause)}% vs ${fmtDec(b.pause)}%).`)
                : ` La tasa de detención peatonal se mantiene equilibrada entre ambos accesos (${fmtDec(v.pause)}% y ${fmtDec(b.pause)}%).`;

            compTakeawayBox.innerHTML = `<strong>Lectura comparada:</strong> El mayor ritmo de paso lo registra <strong>${fasterCity}</strong>. ${riskPhrase}${pausePhrase}`;
        }

        // Animaciones GSAP al abrir o cambiar esquinas en el Comparador
        if (animateNow && typeof gsap !== 'undefined' && currentMainView === 'comparador') {
            const leftBars = compButterflyRows.querySelectorAll('.bf-fill-l');
            const rightBars = compButterflyRows.querySelectorAll('.bf-fill-r');
            gsap.fromTo(leftBars, { scaleX: 0, transformOrigin: 'right center' }, { scaleX: 1, duration: 0.72, stagger: 0.055, ease: 'expo.out' });
            gsap.fromTo(rightBars, { scaleX: 0, transformOrigin: 'left center' }, { scaleX: 1, duration: 0.72, stagger: 0.055, ease: 'expo.out' });

            const arcs = compMirrorSvg ? compMirrorSvg.querySelectorAll('path') : [];
            if (arcs.length) {
                gsap.fromTo(arcs, { opacity: 0, scaleY: 0.25, transformOrigin: '50% 85px' }, { opacity: 1, scaleY: 1, duration: 0.65, stagger: 0.02, ease: 'back.out(1.4)' });
            }

            const numElV = document.getElementById('comp-num-v');
            const numElB = document.getElementById('comp-num-b');
            const counterObj = { v: 0, b: 0 };
            gsap.to(counterObj, {
                v: v.flow,
                b: b.flow,
                duration: 0.65,
                ease: 'power2.out',
                onUpdate: () => {
                    if (numElV) numElV.innerText = fmtDec(counterObj.v) + ' pers/min';
                    if (numElB) numElB.innerText = fmtDec(counterObj.b) + ' pers/min';
                }
            });

            if (compTakeawayBox) {
                gsap.fromTo(compTakeawayBox, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.45, ease: 'power2.out' });
            }
        }
    }

    document.querySelectorAll('.pair-pill').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            const p = btn.dataset.pair;
            if (selectCompValpo) selectCompValpo.value = p;
            if (selectCompBaires) selectCompBaires.value = p;
            renderComparator(true);
        });
    });

    if (selectCompValpo) selectCompValpo.addEventListener('change', () => renderComparator(true));
    if (selectCompBaires) selectCompBaires.addEventListener('change', () => renderComparator(true));

    if (btnCompTo3D) {
        btnCompTo3D.addEventListener('click', (e) => {
            e.preventDefault();
            const vId = Number(selectCompValpo ? selectCompValpo.value : 1);
            const bId = Number(selectCompBaires ? selectCompBaires.value : 1);
            switchMainView('3d');

            if (vId === bId) {
                // Par equivalente: encendemos las 6 esquinas en espejo para ver ambos países completos sin duplicar arcos aislados
                showOppositeSide = true;
                setExactCornersAndFrictions([1, 2, 3, 4, 5, 6], []);
                if (territoryMode === 'fusion') switchTerritoryMode('valpo');
                generateThreads(true);
                focusCameraOn(cornerGeometry[vId].x, cornerGeometry[vId].z, 'normal');
            } else {
                // Dos esquinas distintas: mostramos solo la plaza activa arriba sin duplicar abajo
                showOppositeSide = false;
                setExactCornersAndFrictions([vId, bId], []);
                if (territoryMode === 'fusion') switchTerritoryMode('valpo');
                generateThreads(true);
                focusCameraOn(cornerGeometry[vId].x, cornerGeometry[vId].z, 'normal');
            }
        });
    }

    // --- SECCIÓN 03: ESQUINAS ORDENADAS CON EXPLICACIÓN CLARA Y BARRAS ANIMADAS ---
    const radCornersGrid = document.getElementById('rad-corners-grid');
    const radRankingExplainer = document.getElementById('rad-ranking-explainer');
    const btnRadBack3D = document.getElementById('btn-rad-back-3d');
    let radCityFilter = 'all';
    let radSortBy = 'flow';

    function renderRadiografia(animateCards = true) {
        if (!radCornersGrid) return;
        let items = [];
        if (radCityFilter === 'all' || radCityFilter === 'valpo') {
            items = items.concat(Object.values(CORNER_ANALYTICS.valpo));
        }
        if (radCityFilter === 'all' || radCityFilter === 'baires') {
            items = items.concat(Object.values(CORNER_ANALYTICS.baires));
        }

        const sortMeta = {
            flow: {
                key: 'flow',
                max: 31.5,
                label: 'Personas por minuto',
                posTag: 'EN FLUJO / MIN',
                fmt: v => fmtDec(v) + ' pers/min',
                explain: (top) => `<strong>¿Cómo leer este orden?</strong> Las tarjetas están ordenadas de mayor a menor según <strong>cuántas personas pasan cada minuto</strong>. Por eso el <strong>1° lugar</strong> lo ocupa <strong>${top.short} (${top.cityLabel})</strong> con <strong>${fmtDec(top.flow)} personas/min</strong>, seguida en 2° y 3° lugar por las esquinas que le siguen en ritmo.`
            },
            jaywalk: {
                key: 'jaywalk',
                max: 58,
                label: 'Cruza fuera del paso',
                posTag: 'EN CRUCE POR CALLE',
                fmt: v => v + '% por calle',
                explain: (top) => `<strong>¿Cómo leer este orden?</strong> Las tarjetas están ordenadas de mayor a menor según el <strong>porcentaje de personas que cruza fuera del paso de cebra</strong>. El <strong>1° lugar</strong> es <strong>${top.short} (${top.cityLabel})</strong> porque allí el <strong>${top.jaywalk}%</strong> atraviesa directo por la calzada.`
            },
            pause: {
                key: 'pause',
                max: 28,
                label: 'Personas que se detienen',
                posTag: 'EN DETENCIÓN',
                fmt: v => fmtDec(v) + '% se detiene',
                explain: (top) => `<strong>¿Cómo leer este orden?</strong> Las tarjetas están ordenadas de mayor a menor según <strong>qué porcentaje de caminantes frena o espera</strong> en la esquina. El <strong>1° lugar</strong> lo tiene <strong>${top.short} (${top.cityLabel})</strong> con un <strong>${fmtDec(top.pause)}% de detención</strong>.`
            },
            vehicles: {
                key: 'veh',
                max: 18,
                label: 'Tráfico de vehículos',
                posTag: 'EN TRÁFICO',
                fmt: v => fmtDec(v) + ' autos/min',
                explain: (top) => `<strong>¿Cómo leer este orden?</strong> Las tarjetas están ordenadas de mayor a menor según <strong>cuántos autos, colectivos o micros pasan por minuto</strong>. El <strong>1° lugar</strong> es <strong>${top.short} (${top.cityLabel})</strong> con <strong>${fmtDec(top.veh)} vehículos/min</strong>.`
            }
        }[radSortBy];

        items.sort((a, b) => b[sortMeta.key] - a[sortMeta.key]);

        if (radRankingExplainer && items.length > 0) {
            radRankingExplainer.innerHTML = sortMeta.explain(items[0]);
        }

        radCornersGrid.innerHTML = items.map((item, idx) => {
            const colHex = hexFromInt(isLightMode ? cornerGeometry[item.id].lightColor : cornerGeometry[item.id].color);
            const pct = Math.min(100, Math.max(5, (item[sortMeta.key] / sortMeta.max) * 100));
            const rankText = idx === 0 ? `1° LUGAR ${sortMeta.posTag}` : `${idx + 1}° LUGAR`;
            return `
                <article class="rad-card" style="border-top-color:${colHex}">
                    <div class="rc-top">
                        <span class="rc-rank ${idx === 0 ? 'is-first' : ''}">${rankText}</span>
                        <span class="rc-city-badge ${item.city === 'baires' ? 'is-ar' : ''}">${item.cityLabel}</span>
                    </div>
                    <h4 class="rc-title">${item.rankTitle}</h4>
                    <div class="rc-primary-bar">
                        <div class="rc-primary-val">
                            <span>${sortMeta.label}</span>
                            <span style="color:${colHex}">${sortMeta.fmt(item[sortMeta.key])}</span>
                        </div>
                        <div class="rc-bar-bg">
                            <div class="rc-bar-fill" style="width:${pct}%; background:${colHex}"></div>
                        </div>
                    </div>
                    <div class="rc-mini-stats">
                        <div><strong>${fmtDec(item.flow)}/m</strong><span>Peatones</span></div>
                        <div><strong>${item.jaywalk}%</strong><span>Cruce calle</span></div>
                        <div><strong>${fmtDec(item.pause)}%</strong><span>Pausa</span></div>
                    </div>
                    <div class="rc-foot">
                        <span class="rc-sample">${formatNumber(item.total)} pers. (${item.min} min)</span>
                        <button class="rc-jump-btn" data-jump-city="${item.city}" data-jump-corner="${item.id}">Enfocar 3D ↗</button>
                    </div>
                </article>
            `;
        }).join('');

        if (animateCards && typeof gsap !== 'undefined' && currentMainView === 'radiografia') {
            const cards = radCornersGrid.querySelectorAll('.rad-card');
            const fills = radCornersGrid.querySelectorAll('.rc-bar-fill');
            gsap.fromTo(cards, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.38, stagger: 0.03, ease: 'power2.out' });
            gsap.fromTo(fills, { scaleX: 0, transformOrigin: 'left center' }, { scaleX: 1, duration: 0.72, stagger: 0.03, ease: 'expo.out' });
        }

        radCornersGrid.querySelectorAll('.rc-jump-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                const targetCity = btn.dataset.jumpCity;
                const cId = Number(btn.dataset.jumpCorner);
                switchMainView('3d');
                showOppositeSide = false;
                setExactCornersAndFrictions([1, 2, 3, 4, 5, 6], []);
                if (territoryMode !== targetCity) {
                    switchTerritoryMode(targetCity);
                }
                generateThreads(true);
                focusCameraOn(cornerGeometry[cId].x, cornerGeometry[cId].z, 'normal');
            });
        });
    }

    document.querySelectorAll('.rad-chip').forEach(chip => {
        chip.addEventListener('click', (e) => {
            e.preventDefault();
            radCityFilter = chip.dataset.radCity;
            document.querySelectorAll('.rad-chip').forEach(c => c.classList.toggle('active', c === chip));
            renderRadiografia(true);
        });
    });

    document.querySelectorAll('.rad-sort').forEach(sBtn => {
        sBtn.addEventListener('click', (e) => {
            e.preventDefault();
            radSortBy = sBtn.dataset.radSort;
            document.querySelectorAll('.rad-sort').forEach(s => s.classList.toggle('active', s === sBtn));
            renderRadiografia(true);
        });
    });

    if (btnRadBack3D) {
        btnRadBack3D.addEventListener('click', (e) => {
            e.preventDefault();
            switchMainView('3d');
        });
    }

    // Re-animar barras de encuestas al hacer scroll hasta el bloque inferior de la Sección 03
    const surveyBlockEl = document.querySelector('.rad-surveys-block');
    if (surveyBlockEl && typeof IntersectionObserver !== 'undefined') {
        const obs = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting && currentMainView === 'radiografia') {
                    animateSurveyBars();
                }
            });
        }, { root: sectionRadiografia, threshold: 0.18 });
        obs.observe(surveyBlockEl);
    }

    renderComparator(false);
    renderRadiografia(false);
    syncResetButtonVisibility();

    const mobileMenuBtn = document.getElementById('mobile-menu-btn');
    const sidebar = document.getElementById('sidebar');
    if (mobileMenuBtn && sidebar) {
        mobileMenuBtn.addEventListener('click', () => {
            const isOpen = sidebar.classList.toggle('open');
            mobileMenuBtn.innerText = isOpen ? 'Cerrar ✕' : 'Menú';
        });
    }

    window.addEventListener('resize', () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        updateCameraOffset();
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    });
});
