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
    scene.fog = new THREE.FogExp2(0xf4f3ef, 0.00082);

    const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 1, 3200);
    camera.position.set(-420, 35, 220);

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
    controls.target.set(0, 30, 0);

    // =========================================================================
    // ARQUITECTURA DE ESCENA CON GIRO REAL DE 180° (ESPEJO ARRIBA / ABAJO)
    // =========================================================================
    const mainGroup = new THREE.Group();
    scene.add(mainGroup);

    // flipGroup rota 180° (0 <-> Math.PI) para invertir qué ciudad queda ARRIBA y cuál ABAJO sin que ninguna desaparezca
    const flipGroup = new THREE.Group();
    mainGroup.add(flipGroup);

    // Cara A: Valparaíso (en flip=0 está ARRIBA; en flip=PI pasa ABAJO)
    const valpoSideGroup = new THREE.Group();
    const valpoThreadsGroup = new THREE.Group();
    const valpoBaseDotsGroup = new THREE.Group();
    valpoSideGroup.add(valpoThreadsGroup, valpoBaseDotsGroup);
    flipGroup.add(valpoSideGroup);

    // Cara B: Buenos Aires (montada a Math.PI en modo espejo -> en flip=0 está ABAJO; en flip=PI queda ARRIBA y al derecho; en Fusión se pliega a 0)
    const bairesSideGroup = new THREE.Group();
    bairesSideGroup.rotation.x = Math.PI;
    const bairesThreadsGroup = new THREE.Group();
    const bairesBaseDotsGroup = new THREE.Group();
    bairesSideGroup.add(bairesThreadsGroup, bairesBaseDotsGroup);
    flipGroup.add(bairesSideGroup);

    // Costura horizontal sutil en y=0 que divide ambos hemisferios cuando están en espejo
    const horizonSeamGroup = new THREE.Group();
    flipGroup.add(horizonSeamGroup);

    // Nodos interactivos superiores (etiquetas 3D, esferas activas, anillos y maquetas urbanas)
    const labelsGroup = new THREE.Group();
    const concretoGroup = new THREE.Group();
    const effectsGroup = new THREE.Group();
    mainGroup.add(labelsGroup, concretoGroup, effectsGroup);

    // --- ESTADO GLOBAL ---
    let isAbstract = true;
    let isLightMode = true;           // Modo Claro por defecto
    let territoryMode = 'valpo';      // 'valpo' (Valpo arriba, BA abajo) | 'baires' (BA arriba, Valpo abajo) | 'fusion' (Ambos unidos arriba)
    let showOppositeSide = true;      // Mantener visible u ocultar el hemisferio inferior
    let fusionSplitVisual = false;    // En modo fusión: distinguir visualmente ondas de Chile vs. Argentina
    let globalSpeed = 0.2;
    let isIntroPlaying = true;
    let isFlipping = false;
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
    const scenarioObjects = {};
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

    // --- COORDENADAS Y COLORES COMPARTIDOS POR LAS 6 ESQUINAS EQUIVALENTES ---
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
    // BASE DE DATOS COMPLETA: VALPARAÍSO, BUENOS AIRES Y FUSIÓN (CONCLUSIONES)
    // =========================================================================
    const DATASETS = {
        valpo: {
            subtitle: "Valparaíso Arriba • Bs. As. Abajo",
            leyendaTitle: "VALPARAÍSO ARRIBA · BS. AS. ABAJO",
            leyendaDesc: "12.299 personas arriba (Plaza Sotomayor) • 3.639 reflejadas abajo (Plaza de Mayo).\nPulsa Bs. As. ↻ en el menú para girar 180° y subir Buenos Aires.",
            cornersTitle: "Esquinas de Plaza Sotomayor",
            scenariosTitle: "Trayectos más Frecuentes",
            frictionsTitle: "Obstáculos en el Camino",
            mapTitle: "PLAZA SOTOMAYOR (VALPARAÍSO, CHILE)",
            mapRoute: "12.299 personas observadas • 539 min",
            mapMetricLeftVal: "12.299 personas",
            mapMetricLeftLbl: "Contadas en las 6 esquinas",
            mapMetricRightVal: "Hasta 56%",
            mapMetricRightLbl: "Cruza fuera del paso",
            mapDesc: "Muestra el Edificio de la Armada al nor-poniente, las dos islas centrales de Plaza Sotomayor (jardineras y Monumento a los Héroes de Iquique), las calles Prat, Cochrane y Blanco, y Estación Puerto.",
            corners: {
                1: {
                    btnLabel: "1. Calle Blanco (Paraderos)",
                    spriteText: "1. CALLE BLANCO",
                    fullName: "ESQUINA 1: CALLE BLANCO (PARADEROS)",
                    shortLabel: "Calle Blanco",
                    minutosObs: 100,
                    peatonesTotal: 2650,
                    peatonesMin: 26.5,
                    pausaLabel: "7% se detiene",
                    pausaSub: "A esperar micro o semáforo",
                    cruceInformalPct: 19,
                    vehMin: 16.0,
                    data: "Es la esquina por donde pasa más gente de Plaza Sotomayor. Aquí bajan muchas personas de las micros para caminar hacia el Metro Puerto o ir a hacer trámites."
                },
                2: {
                    btnLabel: "2. Salida Metro Puerto",
                    spriteText: "2. METRO PUERTO",
                    fullName: "ESQUINA 2: SALIDA METRO PUERTO",
                    shortLabel: "Metro Puerto",
                    minutosObs: 89,
                    peatonesTotal: 2350,
                    peatonesMin: 26.4,
                    pausaLabel: "9% se detiene",
                    pausaSub: "Comida al paso y semáforo",
                    cruceInformalPct: 27,
                    vehMin: 14.2,
                    data: "El segundo punto con más movimiento en Valparaíso. Recibe las olas de pasajeros que salen del tren en Estación Puerto y se cruzan con los locales de comida."
                },
                3: {
                    btnLabel: "3. Cochrane Norte (Comercio)",
                    spriteText: "3. COCHRANE NORTE",
                    fullName: "ESQUINA 3: COCHRANE NORTE (COMERCIO)",
                    shortLabel: "Cochrane Norte",
                    minutosObs: 90,
                    peatonesTotal: 1953,
                    peatonesMin: 21.7,
                    pausaLabel: "11% se detiene",
                    pausaSub: "Hasta 19 esperando micro",
                    cruceInformalPct: 43,
                    vehMin: 11.1,
                    data: "Es donde más gente se detiene en Sotomayor (11%). Como la vereda es angosta y paran muchas micros, se acumulan filas de espera afuera de los locales."
                },
                4: {
                    btnLabel: "4. Cochrane Sur (Cruce)",
                    spriteText: "4. COCHRANE SUR",
                    fullName: "ESQUINA 4: COCHRANE SUR (CRUCE)",
                    shortLabel: "Cochrane Sur",
                    minutosObs: 90,
                    peatonesTotal: 1800,
                    peatonesMin: 20.0,
                    pausaLabel: "9% se detiene",
                    pausaSub: "Paradero hacia el puerto",
                    cruceInformalPct: 56,
                    vehMin: 9.5,
                    data: "Aquí más de la mitad de las personas (56%) cruza la calle por fuera del paso de cebra para ahorrar tiempo o alcanzar la micro, pasando entre medio de los autos."
                },
                5: {
                    btnLabel: "5. Calle Prat (Bancos)",
                    spriteText: "5. CALLE PRAT",
                    fullName: "ESQUINA 5: CALLE PRAT (BANCOS)",
                    shortLabel: "Calle Prat",
                    minutosObs: 80,
                    peatonesTotal: 1872,
                    peatonesMin: 23.4,
                    pausaLabel: "5% se detiene",
                    pausaSub: "Paso rápido de oficinas",
                    cruceInformalPct: 44,
                    vehMin: 10.1,
                    data: "Sector de bancos y oficinas. Es donde menos gente se queda detenida en Valparaíso (solo 5%): casi todos caminan rápido rumbo al trabajo o a hacer trámites."
                },
                6: {
                    btnLabel: "6. Edificio Armada",
                    spriteText: "6. EDIFICIO ARMADA",
                    fullName: "ESQUINA 6: EDIFICIO DE LA ARMADA",
                    shortLabel: "Edificio Armada",
                    minutosObs: 90,
                    peatonesTotal: 1674,
                    peatonesMin: 18.6,
                    pausaLabel: "5% se detiene",
                    pausaSub: "Sombra y borde Barrio Puerto",
                    cruceInformalPct: 49,
                    vehMin: 8.4,
                    data: "Acceso desde el Barrio Puerto frente al edificio de la Armada. Es una explanada abierta al sol donde casi la mitad de la gente (49%) corta camino en diagonal."
                }
            },
            scenarios: {
                intermodal: {
                    btnLabel: "Transbordo: Micro ↔ Metro",
                    corners: [1, 2],
                    x: 260, z: 0,
                    badge: "TRAYECTO FRECUENTE • VALPARAÍSO",
                    name: "TRANSBORDO: MICRO ↔ METRO PUERTO",
                    peatonesCombinados: "5.000 personas",
                    flujoCombinado: "53 personas/min",
                    data: "Es el trayecto más transitado de Plaza Sotomayor (2.650 personas en Calle Blanco + 2.350 en Metro Puerto). Muestra el paso continuo de quienes cambian entre micro y tren.",
                    color: '#0f7d94'
                },
                laboral: {
                    btnLabel: "Camino Rápido: Bancos ↔ Paraderos",
                    corners: [4, 5],
                    x: -130, z: 150,
                    badge: "TRAYECTO FRECUENTE • VALPARAÍSO",
                    name: "CAMINO RÁPIDO: BANCOS ↔ PARADEROS",
                    peatonesCombinados: "3.672 personas",
                    flujoCombinado: "43 personas/min",
                    data: "Conecta la zona de bancos de Calle Prat con los paraderos de Cochrane Sur. Es un flujo apurado donde más de la mitad cruza fuera del paso de cebra esquivando autos.",
                    color: '#248737'
                },
                paseo: {
                    btnLabel: "Paseo: Comercio ↔ Monumento",
                    corners: [3, 6],
                    x: -130, z: -150,
                    badge: "TRAYECTO FRECUENTE • VALPARAÍSO",
                    name: "PASEO: COMERCIO ↔ MONUMENTO",
                    peatonesCombinados: "3.627 personas",
                    flujoCombinado: "40 personas/min",
                    data: "Une la vereda comercial con sombra de Cochrane Norte con la gran explanada abierta al sol frente al Edificio de la Armada y el Monumento.",
                    color: '#b81d43'
                }
            },
            frictions: {
                vehiculos: {
                    btnLabel: "Paso de Autos y Micros",
                    x: -260, z: 0, r: 165,
                    badge: "OBSTÁCULO • VALPARAÍSO",
                    name: "PASO DE AUTOS Y MICROS",
                    statsTag: "Principal molestia al caminar (26%)",
                    metricsHtml: `
                        <div class="tt-metric-box">
                            <span class="tt-metric-val" style="color:#e02424">16 autos/min</span>
                            <span class="tt-metric-lbl">Pasan en Calle Blanco</span>
                        </div>
                        <div class="tt-metric-box">
                            <span class="tt-metric-val">26% encuestados</span>
                            <span class="tt-metric-lbl">Lo señala como riesgo</span>
                        </div>
                    `,
                    data: "Las ondas dan saltos bruscos hacia arriba para mostrar el momento en que las personas deben frenar o correr para esquivar autos, taxis y micros.",
                    hex: '#ff4444'
                },
                personas: {
                    btnLabel: "Veredas Llenas de Gente",
                    x: 130, z: -150, r: 145,
                    badge: "OBSTÁCULO • VALPARAÍSO",
                    name: "VEREDAS LLENAS DE GENTE",
                    statsTag: "Tapones en paraderos y salidas",
                    metricsHtml: `
                        <div class="tt-metric-box">
                            <span class="tt-metric-val" style="color:#d98200">Hasta 19 personas</span>
                            <span class="tt-metric-lbl">Esperando micro juntas</span>
                        </div>
                        <div class="tt-metric-box">
                            <span class="tt-metric-val">11% se detiene</span>
                            <span class="tt-metric-lbl">En vereda de Cochrane</span>
                        </div>
                    `,
                    data: "Las ondas se enrollan cerca del suelo mostrando dónde la vereda es angosta y quienes salen del Metro Puerto chocan con la fila del paradero.",
                    hex: '#ffaa00'
                },
                desorientacion: {
                    btnLabel: "Cruces sin Señalización",
                    x: -30, z: 50, r: 155,
                    badge: "OBSTÁCULO • VALPARAÍSO",
                    name: "CRUCES SIN SEÑALIZACIÓN",
                    statsTag: "Falta de pasos claros en el centro",
                    metricsHtml: `
                        <div class="tt-metric-box">
                            <span class="tt-metric-val" style="color:#8e44ad">56% de la gente</span>
                            <span class="tt-metric-lbl">Cruza sin paso de cebra</span>
                        </div>
                        <div class="tt-metric-box">
                            <span class="tt-metric-val">17% encuestados</span>
                            <span class="tt-metric-lbl">Se desorienta al cruzar</span>
                        </div>
                    `,
                    data: "Las ondas pierden su dirección recta y zigzaguean porque en el centro faltan señales claras, haciendo que la gente cruce por cualquier parte.",
                    hex: '#9b59b6'
                }
            }
        },

        baires: {
            subtitle: "Buenos Aires Arriba • Valparaíso Abajo",
            leyendaTitle: "BUENOS AIRES ARRIBA · VALPARAÍSO ABAJO",
            leyendaDesc: "3.639 personas arriba (Plaza de Mayo) • 12.299 reflejadas abajo (Valparaíso).\nPulsa Valparaíso ↻ para volver a invertir o Fusión ⊕ para unir ambos.",
            cornersTitle: "Esquinas de Plaza de Mayo",
            scenariosTitle: "Trayectos más Frecuentes",
            frictionsTitle: "Obstáculos en el Camino",
            mapTitle: "PLAZA DE MAYO (BUENOS AIRES, ARGENTINA)",
            mapRoute: "3.639 personas observadas • 239 min",
            mapMetricLeftVal: "3.639 personas",
            mapMetricLeftLbl: "Contadas entre 19 y 21 nov",
            mapMetricRightVal: "Máximo 24%",
            mapMetricRightLbl: "Cruza fuera de senda",
            mapDesc: "Reproduce el trazado real de Plaza de Mayo: el tridente poniente de Av. de Mayo con Diagonal Norte y Diagonal Sur, el Cabildo, la Catedral, el Banco Nación, la Pirámide con sus senderos radiales y la Casa Rosada.",
            corners: {
                1: {
                    btnLabel: "1. Calle Balcarce (Casa Rosada)",
                    spriteText: "1. CALLE BALCARCE",
                    fullName: "ESQUINA 1: H. YRIGOYEN Y BALCARCE (CASA ROSADA)",
                    shortLabel: "Calle Balcarce",
                    minutosObs: 40,
                    peatonesTotal: 625,
                    peatonesMin: 15.6,
                    pausaLabel: "8% se detiene",
                    pausaSub: "Frente a Casa Rosada sur",
                    cruceInformalPct: 16,
                    vehMin: 6.2,
                    data: "Segundo punto con más movimiento total en Plaza de Mayo (con picos de 25 personas/min). Une el costado sur de la Casa Rosada con Av. Hipólito Yrigoyen."
                },
                2: {
                    btnLabel: "2. Banco Nación (Av. Rivadavia)",
                    spriteText: "2. BANCO NACIÓN",
                    fullName: "ESQUINA 2: AV. RIVADAVIA Y BANCO NACIÓN",
                    shortLabel: "Banco Nación",
                    minutosObs: 40,
                    peatonesTotal: 598,
                    peatonesMin: 15.0,
                    pausaLabel: "23% se detiene",
                    pausaSub: "Semáforos y colectivos",
                    cruceInformalPct: 17,
                    vehMin: 8.4,
                    data: "Esquina activa frente a la gran ochava del Banco Nación y paradas de colectivos en Av. Rivadavia. Casi 1 de cada 4 personas (23%) hace pausa aquí."
                },
                3: {
                    btnLabel: "3. Calle Reconquista (Paraderos)",
                    spriteText: "3. RECONQUISTA",
                    fullName: "ESQUINA 3: AV. RIVADAVIA Y RECONQUISTA",
                    shortLabel: "Reconquista",
                    minutosObs: 40,
                    peatonesTotal: 1235,
                    peatonesMin: 30.9,
                    pausaLabel: "13% se detiene",
                    pausaSub: "Hasta 10 esperando colectivo",
                    cruceInformalPct: 20,
                    vehMin: 13.4,
                    data: "¡Líder absoluta en flujo por minuto de ambos países (31 personas/min)! Conecta el corazón de oficinas de calle Reconquista con los paraderos de Av. Rivadavia."
                },
                4: {
                    btnLabel: "4. Calle Defensa (Ministerio)",
                    spriteText: "4. CALLE DEFENSA",
                    fullName: "ESQUINA 4: H. YRIGOYEN Y DEFENSA (SUR)",
                    shortLabel: "Calle Defensa",
                    minutosObs: 30,
                    peatonesTotal: 389,
                    peatonesMin: 13.0,
                    pausaLabel: "Hasta 14 esperan",
                    pausaSub: "Paraderos de colectivos (pausa s/r)",
                    cruceInformalPct: 23,
                    vehMin: 13.0,
                    data: "Borde sur frente a AFIP / Ministerio de Economía y salida hacia San Telmo. Registra filas de hasta 14 personas esperando colectivo y 23% de cruce libre."
                },
                5: {
                    btnLabel: "5. Bolívar Sur (Cabildo)",
                    spriteText: "5. BOLÍVAR SUR",
                    fullName: "ESQUINA 5: BOLÍVAR SUR Y DIAGONAL SUR (CABILDO)",
                    shortLabel: "Bolívar Sur",
                    minutosObs: 30,
                    peatonesTotal: 505,
                    peatonesMin: 16.8,
                    pausaLabel: "17 autos/min",
                    pausaSub: "Mayor flujo vehicular (pausa s/r)",
                    cruceInformalPct: 24,
                    vehMin: 16.8,
                    data: "Encuentro de Bolívar, Hipólito Yrigoyen y Diagonal Sur junto al Cabildo. Registra el mayor tráfico vehicular (17 autos/min) y el máximo cruce libre de Bs. As. (24%)."
                },
                6: {
                    btnLabel: "6. Catedral y Subte (Bolívar)",
                    spriteText: "6. CATEDRAL Y SUBTE",
                    fullName: "ESQUINA 6: CATEDRAL, DIAG. NORTE Y SUBTE",
                    shortLabel: "Catedral y Subte",
                    minutosObs: 30,
                    peatonesTotal: 287,
                    peatonesMin: 9.6,
                    pausaLabel: "26% se detiene",
                    pausaSub: "Récord de pausa y turismo",
                    cruceInformalPct: 18,
                    vehMin: 9.5,
                    data: "Remate de Diagonal Norte frente a la Catedral Metropolitana y bocas de Subte D y E. Es donde más gente se detiene (26%) entre turistas, guías y encuentros."
                }
            },
            scenarios: {
                intermodal: {
                    btnLabel: "Cruce Central: Reconquista ↔ Defensa",
                    corners: [3, 4],
                    x: 0, z: 0,
                    badge: "TRAYECTO FRECUENTE • BUENOS AIRES",
                    name: "CRUCE CENTRAL: RECONQUISTA ↔ DEFENSA",
                    peatonesCombinados: "1.624 personas",
                    flujoCombinado: "44 personas/min",
                    data: "El eje más transitado de Plaza de Mayo (1.235 en Reconquista + 389 en Defensa). Une el corredor de oficinas del norte con los paraderos de colectivos de ambos lados.",
                    color: '#b81d43'
                },
                laboral: {
                    btnLabel: "Diagonal Cívica: Cabildo ↔ B. Nación",
                    corners: [2, 5],
                    x: 0, z: 0,
                    badge: "TRAYECTO FRECUENTE • BUENOS AIRES",
                    name: "DIAGONAL CÍVICA: CABILDO ↔ BANCO NACIÓN",
                    peatonesCombinados: "1.103 personas",
                    flujoCombinado: "32 personas/min",
                    data: "Atraviesa en diagonal toda la plaza pasando junto a la Pirámide desde Bolívar Sur y el Cabildo hasta el Banco Nación.",
                    color: '#1247ad'
                },
                paseo: {
                    btnLabel: "Paseo Histórico: Catedral ↔ Casa Rosada",
                    corners: [1, 6],
                    x: 20, z: 0,
                    badge: "TRAYECTO FRECUENTE • BUENOS AIRES",
                    name: "PASEO HISTÓRICO: CATEDRAL ↔ CASA ROSADA",
                    peatonesCombinados: "912 personas",
                    flujoCombinado: "25 personas/min",
                    data: "Recorrido turístico y pausado que cruza la Pirámide y el monumento a Belgrano uniendo la Catedral con la Casa Rosada.",
                    color: '#c98600'
                }
            },
            frictions: {
                vehiculos: {
                    btnLabel: "Cruces Anchos y Colectivos",
                    x: -170, z: 90, r: 175,
                    badge: "OBSTÁCULO • BUENOS AIRES",
                    name: "CRUCES ANCHOS Y COLECTIVOS",
                    statsTag: "28% menciona cruces o autos",
                    metricsHtml: `
                        <div class="tt-metric-box">
                            <span class="tt-metric-val" style="color:#e02424">17 autos/min</span>
                            <span class="tt-metric-lbl">Máximo en Bolívar Sur</span>
                        </div>
                        <div class="tt-metric-box">
                            <span class="tt-metric-val">28% encuestados</span>
                            <span class="tt-metric-lbl">Cruces largos o tráfico</span>
                        </div>
                    `,
                    data: "Las anchas calzadas de Av. Rivadavia, Hipólito Yrigoyen y Bolívar concentran colectivos y taxis constantes, exigiendo apurar el paso antes del cambio de luz.",
                    hex: '#ff4444'
                },
                personas: {
                    btnLabel: "Turistas y Espera de Bus",
                    x: -80, z: -130, r: 160,
                    badge: "OBSTÁCULO • BUENOS AIRES",
                    name: "TURISTAS Y ESPERA DE COLECTIVOS",
                    statsTag: "Grupos guiados y filas en vereda",
                    metricsHtml: `
                        <div class="tt-metric-box">
                            <span class="tt-metric-val" style="color:#d98200">26% se detiene</span>
                            <span class="tt-metric-lbl">Frente a la Catedral</span>
                        </div>
                        <div class="tt-metric-box">
                            <span class="tt-metric-val">18% encuestados</span>
                            <span class="tt-metric-lbl">Menciona gente o grupos</span>
                        </div>
                    `,
                    data: "En Catedral, calle Bolívar y la Pirámide se reúnen grupos grandes de estudiantes y turistas con guías que reducen la velocidad de quienes van al trabajo.",
                    hex: '#ffaa00'
                },
                desorientacion: {
                    btnLabel: "Rejas y Veredas Angostas",
                    x: 195, z: 0, r: 170,
                    badge: "OBSTÁCULO • BUENOS AIRES",
                    name: "REJAS Y FALTA DE ESPACIO PEATONAL",
                    statsTag: "Principal marca en el mapa (31%)",
                    metricsHtml: `
                        <div class="tt-metric-box">
                            <span class="tt-metric-val" style="color:#8e44ad">9 de 29 marcas</span>
                            <span class="tt-metric-lbl">Por falta de espacio</span>
                        </div>
                        <div class="tt-metric-box">
                            <span class="tt-metric-val">Casa Rosada</span>
                            <span class="tt-metric-lbl">Vallado y borde Bolívar</span>
                        </div>
                    `,
                    data: "El vallado perimetral frente a la Casa Rosada y los tramos angostos de calle Bolívar comprimen el paso peatonal, obligando a rodear las rejas.",
                    hex: '#9b59b6'
                }
            }
        },

        fusion: {
            subtitle: "Suma Chile + Argentina • 15.938 personas",
            leyendaTitle: "FUSIÓN CHILE + ARGENTINA ⊕",
            leyendaDesc: "15.938 personas sumadas (778 min • 136 encuestas).\nExplora en el menú los Puntos en Común y las Grandes Diferencias entre ambas plazas.",
            cornersTitle: "Esquinas Equivalentes (Suma)",
            scenariosTitle: "Puntos en Común (Similitudes)",
            frictionsTitle: "Grandes Diferencias (Conclusiones)",
            mapTitle: "TRAZAS SUPERPUESTAS: SOTOMAYOR + PLAZA DE MAYO",
            mapRoute: "15.938 personas • 778 min totales",
            mapMetricLeftVal: "15.938 personas",
            mapMetricLeftLbl: "12.299 Valpo + 3.639 Bs. As.",
            mapMetricRightVal: "56% vs. 24%",
            mapMetricRightLbl: "Cruce libre máx. CL vs. AR",
            mapDesc: "Superpone la cuadrícula portuaria dividida en dos islas de Plaza Sotomayor (trazo negro/gris) con la gran explanada continua, diagonales y rotonda de Plaza de Mayo (trazo turquesa).",
            corners: {
                1: {
                    btnLabel: "1. Blanco + Balcarce (3.275)",
                    spriteText: "1. BLANCO + BALCARCE",
                    fullName: "ESQUINA 1: CALLE BLANCO (CL) + BALCARCE (AR)",
                    shortLabel: "Blanco + Balcarce",
                    minutosObs: 140,
                    peatonesTotal: 3275,
                    peatonesMin: 23.4,
                    data: "Conclusión: Ambas esquinas sur-oriente son las más ordenadas para cruzar en su respectiva ciudad (solo 19% y 16% fuera de paso) y mantienen pocas detenciones (7%–8%)."
                },
                2: {
                    btnLabel: "2. Metro Puerto + B. Nación (2.948)",
                    spriteText: "2. PUERTO + B. NACIÓN",
                    fullName: "ESQUINA 2: METRO PUERTO (CL) + BANCO NACIÓN (AR)",
                    shortLabel: "Puerto + B. Nación",
                    minutosObs: 129,
                    peatonesTotal: 2948,
                    peatonesMin: 22.9,
                    data: "Conclusión: Ambas reciben grandes olas de pasajeros del transporte público, pero en Buenos Aires se detiene más del doble de gente (23% vs. 9%) esperando colectivos y semáforo."
                },
                3: {
                    btnLabel: "3. Cochrane N. + Reconquista (3.188)",
                    spriteText: "3. COCHRANE + RECONQ.",
                    fullName: "ESQUINA 3: COCHRANE N. (CL) + RECONQUISTA (AR)",
                    shortLabel: "Cochrane + Reconquista",
                    minutosObs: 130,
                    peatonesTotal: 3188,
                    peatonesMin: 24.5,
                    data: "Hallazgo clave: Pese a tener menos minutos medidos en Bs. As., Reconquista alcanza 31 personas/min, superando en intensidad por minuto a todas las esquinas de Valparaíso."
                },
                4: {
                    btnLabel: "4. Cochrane S. + Defensa (2.189)",
                    spriteText: "4. COCHRANE S. + DEFENSA",
                    fullName: "ESQUINA 4: COCHRANE SUR (CL) + DEFENSA (AR)",
                    shortLabel: "Cochrane S. + Defensa",
                    minutosObs: 120,
                    peatonesTotal: 2189,
                    peatonesMin: 18.2,
                    data: "Conclusión: Ambas concentran alta espera de buses (13 a 14 personas juntas), pero en Valparaíso la gente arriesga más del doble cruzando a mitad de calle (56% vs. 23%)."
                },
                5: {
                    btnLabel: "5. Prat + Bolívar Sur (2.377)",
                    spriteText: "5. PRAT + BOLÍVAR SUR",
                    fullName: "ESQUINA 5: CALLE PRAT (CL) + BOLÍVAR SUR (AR)",
                    shortLabel: "Prat + Bolívar Sur",
                    minutosObs: 110,
                    peatonesTotal: 2377,
                    peatonesMin: 21.6,
                    data: "Conclusión: El vértice sur-poniente opera en ambos países como corredor rápido de trámites e instituciones con fuerte roce vehicular y alto cruce fuera de paso."
                },
                6: {
                    btnLabel: "6. Armada + Catedral (1.961)",
                    spriteText: "6. ARMADA + CATEDRAL",
                    fullName: "ESQUINA 6: EDIFICIO ARMADA (CL) + CATEDRAL (AR)",
                    shortLabel: "Armada + Catedral",
                    minutosObs: 120,
                    peatonesTotal: 1961,
                    peatonesMin: 16.3,
                    data: "Contraste patrimonial: Frente a la Armada en Valparaíso casi nadie frena (5% pausa, 49% corta en diagonal), mientras en la Catedral de Bs. As. el 26% se detiene."
                }
            },
            scenarios: {
                intermodal: {
                    btnLabel: "Transporte: Metro/Bus + Subte",
                    corners: [1, 2, 3],
                    x: 130, z: -50,
                    badge: "SIMILITUD 1 • CHILE Y ARGENTINA",
                    name: "DESCARGA DE TRANSPORTE PÚBLICO",
                    peatonesCombinados: "9.411 personas",
                    flujoCombinado: "Pulso dominante en ambas",
                    subLeftLabel: "🇨🇱 Blanco + Puerto + Cochrane",
                    subLeftVal: "6.953 pers. (59% llega en bus/tren)",
                    subRightLabel: "🇦🇷 Balcarce + B. Nación + Reconq.",
                    subRightVal: "2.458 pers. (hasta 31/min en E3)",
                    data: "Primera similitud: Tanto en Sotomayor (Metro Puerto y micros) como en Plaza de Mayo (Subte A/D/E y colectivos), las esquinas de transporte marcan el ritmo de toda la plaza.",
                    color: '#0f7d94'
                },
                laboral: {
                    btnLabel: "Paso Rápido: Bancos y Ministerios",
                    corners: [3, 4, 5],
                    x: -90, z: 60,
                    badge: "SIMILITUD 2 • CHILE Y ARGENTINA",
                    name: "CORREDORES RÁPIDOS DE OFICINAS Y TRÁMITES",
                    peatonesCombinados: "7.754 personas",
                    flujoCombinado: "Marcha directa sin pausa",
                    subLeftLabel: "🇨🇱 Eje Prat y Cochrane",
                    subLeftVal: "Solo 5% a 9% se detiene",
                    subRightLabel: "🇦🇷 Reconquista, Defensa y Bolívar",
                    subRightVal: "Flujo continuo de oficinas",
                    data: "Segunda similitud: En los bordes bancarios y ministeriales de ambas ciudades, los peatones caminan solos, rápido y en línea recta, buscando ahorrar cada segundo.",
                    color: '#248737'
                },
                paseo: {
                    btnLabel: "Pausa Central: Monumento y Pirámide",
                    corners: [1, 6],
                    x: 0, z: 0,
                    badge: "SIMILITUD 3 • CHILE Y ARGENTINA",
                    name: "EL CENTRO COMO REFUGIO LENTO Y TURÍSTICO",
                    peatonesCombinados: "5.236 personas",
                    flujoCombinado: "Hasta 26% hace pausa",
                    subLeftLabel: "🇨🇱 Héroes de Iquique",
                    subLeftVal: "Fotos, tours y descanso al sol",
                    subRightLabel: "🇦🇷 Pirámide y Catedral",
                    subRightVal: "26% se detiene a observar",
                    data: "Tercera similitud: En ambas plazas el monumento central funciona como una isla tranquila donde turistas y paseantes bajan la velocidad mientras los bordes corren.",
                    color: '#b81d43'
                }
            },
            frictions: {
                vehiculos: {
                    btnLabel: "Cruzar sin Paso: 56% vs. 24%",
                    x: 0, z: 115, r: 195,
                    badge: "CONCLUSIÓN 1 • CRUCE DE CALLES",
                    name: "CRUZAR FUERA DEL PASO: 56% VALPO VS. 24% BS. AS.",
                    statsTag: "El doble de cruces informales en Valparaíso",
                    metricsHtml: `
                        <div class="tt-metric-box">
                            <span class="tt-city-tag">🇨🇱 Valparaíso</span>
                            <span class="tt-metric-val" style="color:#e02424">Hasta 56%</span>
                            <span class="tt-metric-lbl">Cruza fuera de cebra (Cochrane S.)</span>
                        </div>
                        <div class="tt-metric-box">
                            <span class="tt-city-tag">🇦🇷 Buenos Aires</span>
                            <span class="tt-metric-val" style="color:#0f7d94">Máximo 24%</span>
                            <span class="tt-metric-lbl">Cruza fuera de senda (Bolívar S.)</span>
                        </div>
                    `,
                    data: "Gran diferencia: En Plaza Sotomayor la gente cruza más del doble por fuera del paso habilitado que en Plaza de Mayo, empujada por veredas saturadas y giros continuos de buses.",
                    hex: '#ff4444'
                },
                personas: {
                    btnLabel: "Dónde se Frena: Paraderos vs. Rejas",
                    x: 135, z: -45, r: 185,
                    badge: "CONCLUSIÓN 2 • OBSTÁCULOS FÍSICOS",
                    name: "QUÉ FRENA EL PASO: PARADEROS VS. VALLAS",
                    statsTag: "Distinto origen de los tapones peatonales",
                    metricsHtml: `
                        <div class="tt-metric-box">
                            <span class="tt-city-tag">🇨🇱 Valparaíso</span>
                            <span class="tt-metric-val" style="color:#d98200">Paraderos (19 p.)</span>
                            <span class="tt-metric-lbl">Choque entre Metro y espera</span>
                        </div>
                        <div class="tt-metric-box">
                            <span class="tt-city-tag">🇦🇷 Buenos Aires</span>
                            <span class="tt-metric-val" style="color:#d98200">Rejas y Grupos</span>
                            <span class="tt-metric-lbl">31% marcas por falta de espacio</span>
                        </div>
                    `,
                    data: "Mientras en Sotomayor el tapón nace del choque entre pasajeros del Metro y filas de micros en veredas estrechas, en Plaza de Mayo lo provocan el vallado de Casa Rosada y los grupos guiados.",
                    hex: '#ffaa00'
                },
                desorientacion: {
                    btnLabel: "Comodidad: 47% Valpo vs. 85% Bs. As.",
                    x: 0, z: 0, r: 205,
                    badge: "CONCLUSIÓN 3 • 136 ENCUESTAS",
                    name: "COMODIDAD Y SEGURIDAD: 47% VS. 85%",
                    statsTag: "Contraste en la experiencia de caminar",
                    metricsHtml: `
                        <div class="tt-metric-box">
                            <span class="tt-city-tag">🇨🇱 Sotomayor (n=96)</span>
                            <span class="tt-metric-val" style="color:#8e44ad">47% cómodo</span>
                            <span class="tt-metric-lbl">Nota seguridad: 2,99 de 5,0</span>
                        </div>
                        <div class="tt-metric-box">
                            <span class="tt-city-tag">🇦🇷 P. de Mayo (n=40)</span>
                            <span class="tt-metric-val" style="color:#248737">85% cómodo</span>
                            <span class="tt-metric-lbl">Nota seguridad: 3,73 de 5,0</span>
                        </div>
                    `,
                    data: "Hallazgo central: Aunque ambas plazas soportan hasta 16–17 autos/min, en Plaza de Mayo la gente camina mucho más cómoda y segura gracias a su gran explanada peatonal continua.",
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
    // RENDERIZADO DE FICHAS FLOTANTES (INDIVIDUAL Y COMPARATIVA EN FUSIÓN)
    // =========================================================================
    function renderCornerTooltip(cornerId, mode = 'wave', targetCornerId = null, forcedCity = null) {
        const g = cornerGeometry[cornerId];
        if (!g) return;
        const hex = getCornerActiveHex(cornerId);

        if (territoryMode === 'fusion') {
            const cf = DATASETS.fusion.corners[cornerId];
            const cv = DATASETS.valpo.corners[cornerId];
            const cb = DATASETS.baires.corners[cornerId];

            const originHint = (mode === 'wave' && forcedCity)
                ? (forcedCity === 'valpo' ? ' • HEBRA CHILE' : ' • HEBRA ARGENTINA')
                : '';

            ttBadge.innerText = `SUMA CHILE + ARGENTINA • ${g.colorName.toUpperCase()}${originHint}`;
            ttBadge.style.background = hex;
            ttBadge.style.color = (!isLightMode && Number(cornerId) === 2) ? '#111' : '#fff';

            if (mode === 'wave' && targetCornerId && DATASETS.fusion.corners[targetCornerId] && String(targetCornerId) !== String(cornerId)) {
                ttRoute.innerText = `De ${cf.shortLabel} a ${DATASETS.fusion.corners[targetCornerId].shortLabel}`;
            } else {
                ttRoute.innerText = `${cf.minutosObs} min sumados`;
            }

            ttTitle.innerText = cf.fullName;
            ttMetrics.innerHTML = `
                <div class="tt-metric-box highlight">
                    <div>
                        <span class="tt-metric-val" style="color:${hex}">${formatNumber(cf.peatonesTotal)} personas</span>
                        <span class="tt-metric-lbl">Suma total entre ambas plazas (${cf.minutosObs} min)</span>
                    </div>
                    <div style="text-align:right">
                        <span class="tt-metric-val">~${Math.round(cf.peatonesMin)} / min</span>
                        <span class="tt-metric-lbl">Ritmo conjunto</span>
                    </div>
                </div>
                <div class="tt-metric-box">
                    <span class="tt-city-tag">🇨🇱 ${cv.shortLabel}</span>
                    <span class="tt-metric-val">${formatNumber(cv.peatonesTotal)} (~${Math.round(cv.peatonesMin)}/m)</span>
                    <span class="tt-metric-lbl">${cv.pausaLabel} • ${cv.cruceInformalPct}% sin paso</span>
                </div>
                <div class="tt-metric-box">
                    <span class="tt-city-tag">🇦🇷 ${cb.shortLabel}</span>
                    <span class="tt-metric-val">${formatNumber(cb.peatonesTotal)} (~${Math.round(cb.peatonesMin)}/m)</span>
                    <span class="tt-metric-lbl">${cb.pausaLabel} • ${cb.cruceInformalPct}% sin paso</span>
                </div>
            `;
            ttData.innerText = cf.data;
            tooltip.style.borderLeftColor = hex;
            tooltip.classList.add('visible');
            return;
        }

        const cityKey = (forcedCity === 'valpo' || forcedCity === 'baires') ? forcedCity : territoryMode;
        const c = DATASETS[cityKey].corners[cornerId];
        const isTopCity = (cityKey === territoryMode);
        const posLabel = isTopCity ? 'ARRIBA' : 'REFLEJO INFERIOR';
        const cityName = cityKey === 'valpo' ? 'VALPARAÍSO' : 'BUENOS AIRES';

        ttBadge.innerText = mode === 'wave'
            ? `${cityName} (${posLabel}) • ${g.colorName.toUpperCase()}`
            : `${cityName} • ESQUINA ${cornerId}`;
        ttBadge.style.background = hex;
        ttBadge.style.color = (!isLightMode && Number(cornerId) === 2) ? '#111' : '#fff';

        if (mode === 'wave' && targetCornerId && DATASETS[cityKey].corners[targetCornerId] && String(targetCornerId) !== String(cornerId)) {
            ttRoute.innerText = `De ${c.shortLabel} a ${DATASETS[cityKey].corners[targetCornerId].shortLabel}`;
        } else {
            ttRoute.innerText = `Observado ${c.minutosObs} min`;
        }

        ttTitle.innerText = c.fullName;
        ttMetrics.innerHTML = `
            <div class="tt-metric-box highlight">
                <div>
                    <span class="tt-metric-val" style="color:${hex}">${formatNumber(c.peatonesTotal)} personas</span>
                    <span class="tt-metric-lbl">Pasaron por esta esquina (${c.minutosObs} min)</span>
                </div>
                <div style="text-align:right">
                    <span class="tt-metric-val">~${Math.round(c.peatonesMin)} / min</span>
                    <span class="tt-metric-lbl">Promedio por minuto</span>
                </div>
            </div>
            <div class="tt-metric-box">
                <span class="tt-metric-val">${c.pausaLabel}</span>
                <span class="tt-metric-lbl">${c.pausaSub}</span>
            </div>
            <div class="tt-metric-box">
                <span class="tt-metric-val">${c.cruceInformalPct}% cruza libre</span>
                <span class="tt-metric-lbl">Por fuera del paso habilitado</span>
            </div>
        `;
        ttData.innerText = c.data;
        tooltip.style.borderLeftColor = hex;
        tooltip.classList.add('visible');
    }

    function renderSpecialTooltip(ud) {
        const ds = DATASETS[territoryMode];
        ttBadge.style.color = '#fff';

        if (ud.type === 'scenario') {
            const s = ds.scenarios[ud.id];
            ttBadge.innerText = s.badge;
            ttBadge.style.background = isLightMode ? '#111115' : 'rgba(255,255,255,0.2)';
            ttRoute.innerText = s.corners.map(cid => ds.corners[cid].shortLabel).join(' ↔ ');
            ttTitle.innerText = s.name;

            if (territoryMode === 'fusion') {
                ttMetrics.innerHTML = `
                    <div class="tt-metric-box highlight">
                        <div>
                            <span class="tt-metric-val">${s.peatonesCombinados}</span>
                            <span class="tt-metric-lbl">Suma en las esquinas conectadas</span>
                        </div>
                        <div style="text-align:right">
                            <span class="tt-metric-val" style="font-size:0.95em">${s.flujoCombinado}</span>
                            <span class="tt-metric-lbl">Patrón compartido</span>
                        </div>
                    </div>
                    <div class="tt-metric-box">
                        <span class="tt-city-tag">${s.subLeftLabel}</span>
                        <span class="tt-metric-val" style="font-size:0.9em">${s.subLeftVal}</span>
                    </div>
                    <div class="tt-metric-box">
                        <span class="tt-city-tag">${s.subRightLabel}</span>
                        <span class="tt-metric-val" style="font-size:0.9em">${s.subRightVal}</span>
                    </div>
                `;
            } else {
                const c1 = ds.corners[s.corners[0]];
                const c2 = ds.corners[s.corners[1]];
                ttMetrics.innerHTML = `
                    <div class="tt-metric-box highlight">
                        <div>
                            <span class="tt-metric-val">${s.peatonesCombinados}</span>
                            <span class="tt-metric-lbl">Total sumado entre ambas esquinas</span>
                        </div>
                        <div style="text-align:right">
                            <span class="tt-metric-val">${s.flujoCombinado}</span>
                            <span class="tt-metric-lbl">Movimiento conjunto</span>
                        </div>
                    </div>
                    <div class="tt-metric-box">
                        <span class="tt-metric-val">${formatNumber(c1.peatonesTotal)} personas</span>
                        <span class="tt-metric-lbl">En ${c1.shortLabel}</span>
                    </div>
                    <div class="tt-metric-box">
                        <span class="tt-metric-val">${formatNumber(c2.peatonesTotal)} personas</span>
                        <span class="tt-metric-lbl">En ${c2.shortLabel}</span>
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
            ttBadge.innerText = 'PLANO URBANO';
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
            let defaultOp = isLightMode ? 0.42 : 0.16;

            if (territoryMode === 'fusion' && fusionSplitVisual) {
                defaultOp = isBaires
                    ? (isLightMode ? 0.16 : 0.08)
                    : (isLightMode ? 0.56 : 0.26);
            } else if (territoryMode !== 'fusion' && line.userData.city !== territoryMode) {
                // El lado que está abajo en espejo se mantiene claramente visible pero un punto más suave que el superior
                defaultOp = isLightMode ? 0.28 : 0.12;
            }

            let targetOp = defaultOp;
            if (cornerId) {
                if (line === specificBaseLine) {
                    targetOp = isLightMode ? 1.0 : 0.9;
                } else if (String(line.userData.cornerId) === String(cornerId)) {
                    targetOp = isLightMode ? 0.74 : 0.46;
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

    // --- MARCO HORIZONTAL DEL ESPEJO (Y = 0) ---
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

    // --- NODOS INTERACTIVOS SUPERIORES Y PUNTOS BASE EN CADA CARA ---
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
            sprite.position.set(g.x, 36, g.z);
            sprite.userData = { baseY: 36, phase: Number(key) * 1.1 };

            const dotGeo = new THREE.SphereGeometry(6, 20, 20);
            const dotMat = new THREE.MeshBasicMaterial({ color: getCornerActiveColor(key) });
            const dot = new THREE.Mesh(dotGeo, dotMat);
            dot.position.set(g.x, 0, g.z);

            // Pequeños puntos de anclaje en ambas caras para que el hemisferio inferior también ancle sus ondas visualmente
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
            ring.position.set(g.x, 0.5, g.z);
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
            fRing.position.set(fInit.x, 0.9, fInit.z);
            fRing.visible = false;
            effectsGroup.add(fRing);
            frictionRings[fKey] = fRing;
        });

        ['intermodal', 'laboral', 'paseo'].forEach(sKey => {
            const sInit = DATASETS.valpo.scenarios[sKey];

            const dotGeo = new THREE.SphereGeometry(9.5, 20, 20);
            const dotMat = new THREE.MeshBasicMaterial({ color: 0x111115 });
            const dot = new THREE.Mesh(dotGeo, dotMat);
            dot.position.set(sInit.x, 22, sInit.z);
            dot.visible = false;

            const hitGeo = new THREE.SphereGeometry(135, 16, 16);
            const hitMat = new THREE.MeshBasicMaterial({ visible: false });
            const hitbox = new THREE.Mesh(hitGeo, hitMat);
            hitbox.position.set(sInit.x, 22, sInit.z);
            hitbox.userData = { type: 'scenario', id: sKey, dotMesh: dot };

            labelsGroup.add(dot, hitbox);
            hitboxes.push(hitbox);
            scenarioObjects[sKey] = { dot, hitbox };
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

    // --- GENERADOR DE ONDAS EN CADA CARA (SIEMPRE Y > 0 EN SU ESPACIO LOCAL) ---
    function populateCityThreads(cityKey, targetGroup, activeIds, densityScale = 1.0) {
        const isBaires = cityKey === 'baires';
        const blendMode = isLightMode ? THREE.NormalBlending : THREE.AdditiveBlending;
        const baseOpacity = isLightMode ? 0.42 : 0.16;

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
                        const influence = 1 - (distV / fz.r);
                        const mult = (territoryMode === 'fusion' && isBaires) ? 0.55 : 1.0;
                        px += Math.sin(j * 4) * 58 * influence * mult;
                        py += Math.abs(Math.sin(j * 5)) * 125 * influence * mult;
                    }
                }

                if (frictions.personas) {
                    const fz = activeFrictionDefs.personas;
                    const distP = Math.hypot(px - fz.x, pz - fz.z);
                    if (distP < fz.r) {
                        const influence = 1 - (distP / fz.r);
                        px += Math.sin(j * 2) * 50 * influence;
                        pz += Math.cos(j * 2) * 50 * influence;
                        py = Math.max(2, py - 16 * influence);
                    }
                }

                if (frictions.desorientacion) {
                    const fz = activeFrictionDefs.desorientacion;
                    const distD = Math.hypot(px - fz.x, pz - fz.z);
                    if (distD < fz.r) {
                        const influence = 1 - (distD / fz.r);
                        const mult = (territoryMode === 'fusion' && isBaires) ? 0.5 : 1.0;
                        px += Math.sin(j * 0.8) * 86 * influence * mult;
                        pz += Math.cos(j * 0.6) * 86 * influence * mult;
                        py += Math.sin(j * 1.5) * 38 * influence * mult;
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

        populateCityThreads('valpo', valpoThreadsGroup, activeIds, densityScale);
        populateCityThreads('baires', bairesThreadsGroup, activeIds, densityScale);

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
    // PLANIMETRÍA CAD FIEL: PLAZA SOTOMAYOR Y PLAZA DE MAYO (SIN TRIÁNGULOS)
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

    // Materiales CAD limpios (LineBasicMaterial sobre EdgesGeometry, cero diagonales basura)
    const cadMatValpo = new THREE.LineBasicMaterial({ color: 0x181a20, transparent: true, opacity: 0 });
    const cadSubMatValpo = new THREE.LineBasicMaterial({ color: 0x525665, transparent: true, opacity: 0 });

    const cadMatBaires = new THREE.LineBasicMaterial({ color: 0x181a20, transparent: true, opacity: 0 });
    const cadSubMatBaires = new THREE.LineBasicMaterial({ color: 0x525665, transparent: true, opacity: 0 });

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

    // Extruye un polígono 2D de planta (puntos [x, z]) hacia arriba +Y con bordes arquitectónicos limpios
    function addCadPolygonExtrusion(parent, ptsXZ, height, mat, yBase = 0) {
        const shape = new THREE.Shape();
        ptsXZ.forEach(([px, pz], idx) => {
            // Al rotar X = -PI/2, (shapeX, shapeY) mapea a (worldX = shapeX, worldZ = -shapeY)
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
                // Barras paralelas al eje Z para cruzar de Norte a Sur o viceversa
                addGroundPolyline(parent, [[x + offset, z - width / 2], [x + offset, z + width / 2]], 0.6, mat);
            } else {
                // Barras paralelas al eje X para cruzar de Poniente a Oriente
                addGroundPolyline(parent, [[x - width / 2, z + offset], [x + width / 2, z + offset]], 0.6, mat);
            }
        }
    }

    // Rótulos tipográficos planos sobre las calles y edificios del mapa
    function createGroundMapLabel(text, x, z, rotZDeg = 0, widthWorld = 150, fontPx = 28, isLandmark = false) {
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 96;
        const tex = new THREE.CanvasTexture(canvas);
        tex.minFilter = THREE.LinearFilter;

        const mat = new THREE.MeshBasicMaterial({
            map: tex,
            transparent: true,
            opacity: 0,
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

    // -------------------------------------------------------------------------
    // 1. CONSTRUCCIÓN DE PLAZA SOTOMAYOR (VALPARAÍSO)
    // -------------------------------------------------------------------------
    const sotomayorBlocksGroup = new THREE.Group();
    concretoGroup.add(sotomayorBlocksGroup);

    (function buildSotomayorCadMap() {
        // Dos islas centrales de Plaza Sotomayor divididas por calle Cochrane (x=0)
        // Isla Poniente (con las 6 jardineras reales grabadas)
        addCadBox(sotomayorBlocksGroup, 200, 5, 210, -130, 0, 0, cadMatValpo);
        [-190, -130, -70].forEach(jx => {
            [-55, 15].forEach(jz => {
                addCadBox(sotomayorBlocksGroup, 42, 4, 42, jx, 5, jz, cadSubMatValpo);
                addGroundPolyline(sotomayorBlocksGroup, [[jx - 21, jz - 21], [jx + 21, jz + 21]], 5.5, cadSubMatValpo);
                addGroundPolyline(sotomayorBlocksGroup, [[jx + 21, jz - 21], [jx - 21, jz + 21]], 5.5, cadSubMatValpo);
            });
        });

        // Isla Oriente (Explanada del Monumento a los Héroes de Iquique)
        addCadBox(sotomayorBlocksGroup, 200, 5, 210, 130, 0, 0, cadMatValpo);
        addCadCylinder(sotomayorBlocksGroup, 30, 34, 8, 16, 140, 5, 0, cadMatValpo);
        addCadBox(sotomayorBlocksGroup, 20, 26, 20, 140, 13, 0, cadMatValpo);
        addCadCylinder(sotomayorBlocksGroup, 2, 6, 18, 8, 140, 39, 0, cadMatValpo);
        addGroundPolyline(sotomayorBlocksGroup, [[45, -90], [215, 90]], 5.4, cadSubMatValpo);
        addGroundPolyline(sotomayorBlocksGroup, [[215, -90], [45, 90]], 5.4, cadSubMatValpo);

        // Edificio Comandancia en Jefe de la Armada (fachada patrimonial en U al poniente/norte)
        addCadPolygonExtrusion(sotomayorBlocksGroup, [
            [-415, -200], [-295, -200], [-295, -320], [-415, -320]
        ], 30, cadMatValpo);
        addCadBox(sotomayorBlocksGroup, 110, 28, 210, -355, 0, 0, cadMatValpo);
        addCadBox(sotomayorBlocksGroup, 40, 42, 46, -308, 0, 0, cadMatValpo); // Torre central Armada

        // Manzanas Norte (Serrano/Prat, Cochrane, Blanco, Aduana/Puerto)
        addCadBox(sotomayorBlocksGroup, 200, 24, 115, -130, 0, -252, cadMatValpo);
        addCadBox(sotomayorBlocksGroup, 200, 24, 115, 130, 0, -252, cadMatValpo);
        // Estación Puerto EFE y pasarela hacia el borde costero (Nor-Oriente)
        addCadBox(sotomayorBlocksGroup, 135, 20, 115, 365, 0, -252, cadMatValpo);
        addCadBox(sotomayorBlocksGroup, 135, 22, 210, 365, 0, 0, cadMatValpo);

        // Manzanas Sur (Bancos Prat, Consejo de la Cultura / CENTEX, Hotel / BancoEstado)
        addCadBox(sotomayorBlocksGroup, 115, 26, 120, -355, 0, 255, cadMatValpo);
        addCadBox(sotomayorBlocksGroup, 200, 28, 120, -130, 0, 255, cadMatValpo);
        addCadBox(sotomayorBlocksGroup, 200, 26, 120, 130, 0, 255, cadMatValpo);
        addCadBox(sotomayorBlocksGroup, 135, 24, 120, 365, 0, 255, cadMatValpo);

        // Pasos de cebra en Prat, Cochrane y Blanco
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

    // -------------------------------------------------------------------------
    // 2. CONSTRUCCIÓN FIEL DE PLAZA DE MAYO (BUENOS AIRES)
    //    Incluye: Perímetro curvo real, Pirámide y senderos radiales, Monumento
    //    a Belgrano, Casa Rosada, Cabildo con torre, Av. de Mayo, Diagonal Norte,
    //    Diagonal Sur, Catedral con pórtico, Banco Nación con ochava y cúpula,
    //    Reconquista, Defensa, Bolívar, Balcarce, Rivadavia e H. Yrigoyen.
    // -------------------------------------------------------------------------
    const plazaMayoBlocksGroup = new THREE.Group();
    concretoGroup.add(plazaMayoBlocksGroup);

    (function buildPlazaDeMayoCadMap() {
        // A. GRAN EXPLANADA DE PLAZA DE MAYO CON CABECERA PONIENTE CURVA REAL
        const plazaPts = [];
        // Arco poniente frente a Bolívar y Av. de Mayo (de norte a sur)
        for (let i = 0; i <= 14; i++) {
            const ang = Math.PI * 0.5 + (i / 14) * Math.PI; // 90° a 270°
            const px = -192 + Math.cos(ang) * 36; // llega hasta -228 en el eje central
            const pz = -Math.sin(ang) * 114;      // de -114 (Rivadavia) a +114 (H. Yrigoyen)
            plazaPts.push([px, pz]);
        }
        // Borde sur (Av. Hipólito Yrigoyen) hasta Balcarce
        plazaPts.push([222, 114]);
        // Cabecera oriente frente a Casa Rosada (con ligera curva norte hacia Banco Nación)
        plazaPts.push([228, 85]);
        plazaPts.push([228, -85]);
        plazaPts.push([214, -114]);

        addCadPolygonExtrusion(plazaMayoBlocksGroup, plazaPts, 4.5, cadMatBaires, 0);

        // B. PIRÁMIDE DE MAYO (ROTONDA CENTRAL-PONIENTE + OBELISCO + 8 SENDEROS RADIALES)
        const pirX = -38, pirZ = 0;
        addCadCylinder(plazaMayoBlocksGroup, 44, 44, 2.5, 28, pirX, 4.5, pirZ, cadMatBaires);
        addCadCylinder(plazaMayoBlocksGroup, 19, 21, 3.5, 20, pirX, 7, pirZ, cadSubMatBaires);
        addCadBox(plazaMayoBlocksGroup, 14, 12, 14, pirX, 10.5, pirZ, cadMatBaires);
        addCadCylinder(plazaMayoBlocksGroup, 1.4, 6.2, 38, 4, pirX, 22.5, pirZ, cadMatBaires, Math.PI / 4);

        // Senderos internos axiales y diagonales reales de Plaza de Mayo
        const radialTargets = [
            [-224, 0],     // Eje Av. de Mayo
            [116, 0],      // Eje hacia Belgrano y Casa Rosada
            [-38, -112],   // Eje transversal norte
            [-38, 112],    // Eje transversal sur
            [-198, -92],   // Diagonal hacia Catedral (E6)
            [-198, 92],    // Diagonal hacia Bolívar Sur / Cabildo (E5)
            [195, -96],    // Diagonal hacia Banco Nación (E2)
            [195, 96]      // Diagonal hacia Balcarce Sur (E1)
        ];
        radialTargets.forEach(([tx, tz]) => {
            const dx = tx - pirX, dz = tz - pirZ;
            const len = Math.hypot(dx, dz);
            const sx = pirX + (dx / len) * 45;
            const sz = pirZ + (dz / len) * 45;
            addGroundPolyline(plazaMayoBlocksGroup, [[sx, sz], [tx, tz]], 5.0, cadSubMatBaires);
        });

        // C. MONUMENTO ECUESTRE A MANUEL BELGRANO + MÁSTIL FRENTE A CASA ROSADA
        const belX = 142, belZ = 0;
        addCadCylinder(plazaMayoBlocksGroup, 23, 25, 2.5, 20, belX, 4.5, belZ, cadMatBaires);
        addCadBox(plazaMayoBlocksGroup, 16, 11, 10, belX, 7, belZ, cadMatBaires);
        addCadBox(plazaMayoBlocksGroup, 9, 8, 4.5, belX, 18, belZ, cadMatBaires);
        // Mástil monumental
        addCadCylinder(plazaMayoBlocksGroup, 0.6, 1.5, 48, 6, 184, 4.5, 0, cadSubMatBaires);

        // Línea punteada del vallado frente a Casa Rosada
        for (let vz = -102; vz <= 96; vz += 18) {
            addGroundPolyline(plazaMayoBlocksGroup, [[210, vz], [210, vz + 10]], 5.2, cadSubMatBaires);
        }

        // D. CASA ROSADA (ORIENTE, X = +296 a +398: PLANTA EN H CON ARCO CENTRAL Y ALAS)
        addCadPolygonExtrusion(plazaMayoBlocksGroup, [
            [296, -114], [342, -114], [342, -96], [396, -96],
            [396, 96],   [342, 96],   [342, 114], [296, 114],
            [296, 32],   [312, 32],   [312, -32], [296, -32]
        ], 32, cadMatBaires);
        // Pórtico/balcón central sobre el arco de Balcarce
        addCadBox(plazaMayoBlocksGroup, 22, 12, 64, 309, 24, 0, cadMatBaires);

        // E. TRIDENTE PONIENTE: AV. DE MAYO + DIAGONAL NORTE + DIAGONAL SUR + CABILDO
        // 1. Cabildo de Buenos Aires (entre Av. de Mayo z=+32 e Hipólito Yrigoyen z=+122, cortado atrás por Diag. Sur)
        addCadPolygonExtrusion(plazaMayoBlocksGroup, [
            [-296, 32], [-296, 122], [-356, 122], [-375, 98], [-375, 32]
        ], 22, cadMatBaires);
        // Torre histórica del Cabildo con cúpula
        addCadBox(plazaMayoBlocksGroup, 22, 24, 22, -307, 22, 76, cadMatBaires);
        addCadCylinder(plazaMayoBlocksGroup, 2, 11, 12, 8, -307, 46, 76, cadMatBaires);

        // 2. Manzana Triangular Suroeste (al otro lado de Diagonal Sur: Av. Julio A. Roca)
        addCadPolygonExtrusion(plazaMayoBlocksGroup, [
            [-296, 185], [-296, 320], [-455, 320], [-365, 185]
        ], 25, cadMatBaires);
        // Manzana entre Av. de Mayo y Diagonal Sur al fondo poniente
        addCadPolygonExtrusion(plazaMayoBlocksGroup, [
            [-405, 32], [-465, 32], [-465, 225], [-405, 138]
        ], 26, cadSubMatBaires);

        // 3. Palacio Municipal / Ex Jefatura (entre Av. de Mayo z=-32 y Diagonal Norte: Av. Roque Sáenz Peña!)
        addCadPolygonExtrusion(plazaMayoBlocksGroup, [
            [-296, -32], [-465, -32], [-465, -235], [-332, -126], [-296, -108]
        ], 28, cadMatBaires);

        // 4. Manzana Triangular Noroeste (sobre Diagonal Norte hacia San Martín / Catedral)
        addCadPolygonExtrusion(plazaMayoBlocksGroup, [
            [-296, -182], [-372, -182], [-465, -268], [-465, -325], [-296, -325]
        ], 26, cadMatBaires);

        // Líneas guía de las calzadas de Av. de Mayo, Diagonal Norte y Diagonal Sur
        addGroundPolyline(plazaMayoBlocksGroup, [[-465, -28], [-290, -28]], 0.5, cadSubMatBaires);
        addGroundPolyline(plazaMayoBlocksGroup, [[-465, 28], [-290, 28]], 0.5, cadSubMatBaires);
        addGroundPolyline(plazaMayoBlocksGroup, [[-465, -242], [-292, -118]], 0.5, cadSubMatBaires);
        addGroundPolyline(plazaMayoBlocksGroup, [[-465, -262], [-366, -178]], 0.5, cadSubMatBaires);
        addGroundPolyline(plazaMayoBlocksGroup, [[-465, 232], [-292, 124]], 0.5, cadSubMatBaires);
        addGroundPolyline(plazaMayoBlocksGroup, [[-465, 258], [-362, 182]], 0.5, cadSubMatBaires);

        // F. BORDE NORTE SOBRE AV. RIVADAVIA (CATEDRAL, RECONQUISTA Y BANCO NACIÓN)
        // 1. Catedral Metropolitana (nave + pórtico neoclásico de 12 columnas + cúpula)
        addCadBox(plazaMayoBlocksGroup, 96, 26, 132, -192, 0, -256, cadMatBaires);
        addCadBox(plazaMayoBlocksGroup, 84, 20, 18, -192, 0, -184, cadMatBaires); // Pórtico frontal
        // Frontón triangular clásico de la Catedral mirando a Plaza de Mayo
        addCadPolygonExtrusion(plazaMayoBlocksGroup, [
            [-234, -175], [-150, -175], [-192, -194]
        ], 9, cadMatBaires, 20);
        addCadCylinder(plazaMayoBlocksGroup, 14, 16, 16, 12, -192, 26, -268, cadMatBaires);

        // 2. Manzana comercial/financiera al poniente de Reconquista
        addCadBox(plazaMayoBlocksGroup, 98, 26, 135, -74, 0, -252, cadMatBaires);

        // 3. Banco de la Nación Argentina (manzana monumental entre Reconquista y 25 de Mayo con ochava real y gran cúpula)
        addCadPolygonExtrusion(plazaMayoBlocksGroup, [
            [26, -184], [212, -184], [234, -206], [234, -320], [26, -320]
        ], 32, cadMatBaires);
        addCadCylinder(plazaMayoBlocksGroup, 32, 36, 22, 20, 130, 32, -250, cadMatBaires); // Gran cúpula Banco Nación

        // Manzana nor-oriente hacia Alem
        addCadBox(plazaMayoBlocksGroup, 105, 24, 135, 345, 0, -252, cadSubMatBaires);

        // G. BORDE SUR SOBRE AV. HIPÓLITO YRIGOYEN (BOLÍVAR, DEFENSA, AFIP Y MIN. ECONOMÍA)
        // 1. Manzana Bolívar – Defensa (con ochava hacia Bolívar Sur)
        addCadPolygonExtrusion(plazaMayoBlocksGroup, [
            [-218, 184], [-26, 184], [-26, 320], [-236, 320], [-236, 202]
        ], 24, cadMatBaires);

        // 2. Ex Banco Hipotecario / AFIP (ARCA) entre Defensa y Balcarce
        addCadPolygonExtrusion(plazaMayoBlocksGroup, [
            [26, 184], [216, 184], [234, 202], [234, 320], [26, 320]
        ], 30, cadMatBaires);

        // 3. Ministerio de Economía (al sur-oriente de Casa Rosada, cruzando Balcarce)
        addCadBox(plazaMayoBlocksGroup, 108, 32, 135, 348, 0, 252, cadMatBaires);

        // H. PASOS PEATONALES EN LAS 6 ESQUINAS DE PLAZA DE MAYO
        addZebraCrosswalk(plazaMayoBlocksGroup, -260, -118, 32, 16, true, cadSubMatBaires);
        addZebraCrosswalk(plazaMayoBlocksGroup, -260, 118, 32, 16, true, cadSubMatBaires);
        addZebraCrosswalk(plazaMayoBlocksGroup, 0, -150, 34, 18, false, cadSubMatBaires);
        addZebraCrosswalk(plazaMayoBlocksGroup, 0, 150, 34, 18, false, cadSubMatBaires);
        addZebraCrosswalk(plazaMayoBlocksGroup, 255, -150, 34, 18, false, cadSubMatBaires);
        addZebraCrosswalk(plazaMayoBlocksGroup, 255, 150, 34, 18, false, cadSubMatBaires);

        // I. RÓTULOS DE CALLES E HITOS REALES EN PLANTA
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

    concretoGroup.visible = false;
    concretoGroup.position.y = -30;

    function syncMapBlocksForMode() {
        const mainOp = isLightMode ? 0.88 : 0.82;
        const subOp = isLightMode ? 0.45 : 0.38;
        const lblOp = isLightMode ? 0.92 : 0.88;

        if (territoryMode === 'valpo') {
            sotomayorBlocksGroup.visible = true;
            plazaMayoBlocksGroup.visible = false;
            cadMatValpo.color.setHex(isLightMode ? 0x16181f : 0x9aa8bc);
            cadSubMatValpo.color.setHex(isLightMode ? 0x5c6070 : 0x566075);
            redrawGroundMapLabels(mapLabelPlanesValpo, null);
        } else if (territoryMode === 'baires') {
            sotomayorBlocksGroup.visible = false;
            plazaMayoBlocksGroup.visible = true;
            cadMatBaires.color.setHex(isLightMode ? 0x16181f : 0x9aa8bc);
            cadSubMatBaires.color.setHex(isLightMode ? 0x5c6070 : 0x566075);
            redrawGroundMapLabels(mapLabelPlanesBaires, null);
        } else {
            // En Fusión se superponen ambos planos con distinción cromática limpia
            sotomayorBlocksGroup.visible = true;
            plazaMayoBlocksGroup.visible = true;
            cadMatValpo.color.setHex(isLightMode ? 0x22252e : 0x8d99ae);
            cadSubMatValpo.color.setHex(isLightMode ? 0x707585 : 0x4f586b);
            cadMatBaires.color.setHex(isLightMode ? 0x0f7d94 : 0x3ec6e0);
            cadSubMatBaires.color.setHex(isLightMode ? 0x3b9aae : 0x267e91);
            redrawGroundMapLabels(mapLabelPlanesValpo, null);
            redrawGroundMapLabels(mapLabelPlanesBaires, isLightMode ? '#0f7d94' : '#3ec6e0');
        }

        if (!isAbstract) {
            const fMult = territoryMode === 'fusion' ? 0.72 : 1.0;
            cadMatValpo.opacity = mainOp * fMult;
            cadSubMatValpo.opacity = subOp * fMult;
            cadMatBaires.opacity = mainOp * (territoryMode === 'fusion' ? 0.82 : 1.0);
            cadSubMatBaires.opacity = subOp * (territoryMode === 'fusion' ? 0.82 : 1.0);

            mapLabelPlanesValpo.forEach(m => { m.material.opacity = territoryMode === 'fusion' ? lblOp * 0.65 : lblOp; });
            mapLabelPlanesBaires.forEach(m => { m.material.opacity = territoryMode === 'fusion' ? lblOp * 0.85 : lblOp; });
        }
    }

    // =========================================================================
    // VISIBILIDAD DE AMBOS LADOS Y ACTUALIZACIÓN DINÁMICA DEL MENÚ IZQUIERDO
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

    function updateHemisphereVisibility() {
        if (territoryMode === 'valpo') {
            // Valparaíso está arriba (siempre visible); Buenos Aires está abajo (visible salvo que el usuario lo oculte)
            valpoSideGroup.visible = true;
            bairesSideGroup.visible = showOppositeSide;
            horizonSeamGroup.visible = showOppositeSide && isAbstract;
            if (mirrorText) mirrorText.innerText = showOppositeSide ? 'Lado Inferior (Bs. As.): Visible' : 'Lado Inferior (Bs. As.): Oculto';
            if (mirrorDot) mirrorDot.classList.toggle('active', showOppositeSide);
        } else if (territoryMode === 'baires') {
            // Buenos Aires pasó arriba (siempre visible); Valparaíso pasó abajo (visible salvo que el usuario lo oculte)
            bairesSideGroup.visible = true;
            valpoSideGroup.visible = showOppositeSide;
            horizonSeamGroup.visible = showOppositeSide && isAbstract;
            if (mirrorText) mirrorText.innerText = showOppositeSide ? 'Lado Inferior (Valparaíso): Visible' : 'Lado Inferior (Valparaíso): Oculto';
            if (mirrorDot) mirrorDot.classList.toggle('active', showOppositeSide);
        } else {
            // En Fusión ambos están plegados arriba juntos
            valpoSideGroup.visible = true;
            bairesSideGroup.visible = true;
            horizonSeamGroup.visible = false;
            if (mirrorText) {
                mirrorText.innerText = fusionSplitVisual
                    ? 'Aporte por País: Chile Sólido / Bs. As. Pulso'
                    : 'Ondas Unidas: Mismo Color por Esquina';
            }
            if (mirrorDot) mirrorDot.classList.toggle('active', fusionSplitVisual);
        }
    }

    function applyTerritoryUI() {
        const ds = DATASETS[territoryMode];

        if (sidebarSubtitle) sidebarSubtitle.innerText = ds.subtitle;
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

        for (let sKey in scenarioObjects) {
            const sData = ds.scenarios[sKey];
            const sObj = scenarioObjects[sKey];
            sObj.dot.position.set(sData.x, 22, sData.z);
            sObj.hitbox.position.set(sData.x, 22, sData.z);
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
            fRing.position.set(fData.x, 0.9, fData.z);
            fRing.scale.set(fData.r, fData.r, 1);
            fHit.position.set(fData.x, 80, fData.z);
            fHit.scale.set(fData.r * 0.95, 1, fData.r * 0.95);
        }

        syncMapBlocksForMode();
        updateHemisphereVisibility();
    }

    // --- TEMA CLARO / OSCURO ---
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
                btnConcreto.style.borderColor = "transparent";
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

        for (let sKey in scenarioObjects) {
            scenarioObjects[sKey].dot.material.color.setHex(isLightMode ? 0x111115 : 0xffffff);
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
        });
    }

    // =========================================================================
    // SECUENCIA CINEMÁTICA INICIAL Y CÁMARA
    // =========================================================================
    function getRestingCameraY() {
        return territoryMode === 'fusion' ? 460 : 350;
    }

    function finishIntro(jumpCamera = true) {
        if (!isIntroPlaying) return;
        isIntroPlaying = false;

        if (skipIntroBtn) skipIntroBtn.classList.add('hidden');
        const cinematicText = document.getElementById('cinematic-text');

        if (introTimeline) introTimeline.kill();
        if (cinematicText && typeof gsap !== 'undefined') {
            gsap.to(cinematicText, { opacity: 0, y: -10, filter: 'blur(8px)', duration: 0.4, ease: "power2.out" });
        }

        if (jumpCamera && typeof gsap !== 'undefined') {
            if (camIntroTween) camIntroTween.kill();
            if (targetIntroTween) targetIntroTween.kill();
            gsap.to(camera.position, {
                x: 0, y: getRestingCameraY(), z: 870,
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
                    if (skipIntroBtn) skipIntroBtn.classList.add('hidden');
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
                x: 0, y: 350, z: 870,
                duration: 16,
                ease: "power2.inOut",
                onComplete: () => {
                    controls.enabled = true;
                    isIntroPlaying = false;
                    if (skipIntroBtn) skipIntroBtn.classList.add('hidden');
                }
            });
            targetIntroTween = gsap.to(controls.target, {
                x: 0, y: 0, z: 0,
                duration: 16,
                ease: "power2.inOut"
            });
        } else {
            camera.position.set(0, 350, 870);
            controls.target.set(0, 0, 0);
            controls.enabled = true;
            isIntroPlaying = false;
            if (skipIntroBtn) skipIntroBtn.classList.add('hidden');
        }
    });

    // --- POSICIONAMIENTO INTELIGENTE DEL TOOLTIP ---
    container.addEventListener('mousemove', (event) => {
        mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
        mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;

        const ttW = tooltip.offsetWidth || 360;
        const ttH = tooltip.offsetHeight || 270;
        const maxLeft = window.innerWidth - ttW - 22;
        const maxTop = window.innerHeight - ttH - 22;
        tooltip.style.left = Math.max(12, Math.min(event.clientX + 16, maxLeft)) + 'px';
        tooltip.style.top = Math.max(12, Math.min(event.clientY + 16, maxTop)) + 'px';
    });

    function focusCameraOn(x, z, type = 'normal') {
        if (typeof gsap === 'undefined' || !isAbstract) return;

        finishIntro(false);
        gsap.killTweensOf(camera.position);
        gsap.killTweensOf(controls.target);
        gsap.killTweensOf(mainGroup.rotation);
        controls.enabled = false;

        gsap.to(mainGroup.rotation, { y: 0, duration: 1.4, ease: "power3.out" });

        if (type === 'scenario') {
            const tlCam = gsap.timeline({ onComplete: () => { controls.enabled = true; } });
            tlCam.to(camera.position, { x: x, y: 560, z: z + 30, duration: 1.4, ease: "power3.out" })
                 .to(camera.position, { x: x + 185, y: 165, z: z + 195, duration: 2.3, ease: "power2.inOut", delay: 0.45 });

            const tlTarget = gsap.timeline();
            tlTarget.to(controls.target, { x: x, y: 0, z: z, duration: 1.4, ease: "power3.out" })
                    .to(controls.target, { x: x, y: 0, z: z, duration: 2.3, ease: "power2.inOut", delay: 0.45 });
        } else {
            gsap.to(controls.target, { x: x, y: 0, z: z, duration: 1.4, ease: "power3.out" });
            gsap.to(camera.position, {
                x: x + 205, y: 205, z: z + 205,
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

        const targetPos = !isAbstract
            ? { x: 0, y: 980, z: 35 }
            : { x: 0, y: getRestingCameraY(), z: 870 };

        gsap.to(controls.target, { x: 0, y: 0, z: 0, duration: 1.5, ease: "power3.inOut" });
        gsap.to(camera.position, {
            x: targetPos.x, y: targetPos.y, z: targetPos.z,
            duration: 1.5,
            ease: "power3.inOut",
            onComplete: () => { controls.enabled = true; }
        });
    }

    // =========================================================================
    // GIRO FÍSICO DE 180° (BUENOS AIRES SUBE ARRIBA Y VALPARAÍSO BAJA ABAJO)
    // Y PLEGADO DE LIBRO EN MODO FUSIÓN
    // =========================================================================
    function switchTerritoryMode(newMode) {
        if (isIntroPlaying || newMode === territoryMode) return;

        const prevMode = territoryMode;
        territoryMode = newMode;
        hoveredTarget = null;
        tooltip.classList.remove('visible');

        applyTerritoryUI();

        // Si entramos o salimos de Fusión regeneramos densidades/deformaciones manteniendo las ondas llenas
        if (prevMode === 'fusion' || newMode === 'fusion' || activeScenario || frictions.vehiculos || frictions.personas || frictions.desorientacion) {
            generateThreads(false);
            // Para que durante el giro se vea el volumen completo y no recién naciendo desde cero:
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

            // Ocultamos sutilmente las etiquetas flotantes a mitad del giro de 180° y las revelamos con la nueva ciudad arriba
            gsap.fromTo(labelsGroup.position, { y: -8 }, { y: 0, duration: 1.2, ease: "expo.out" });

            if (prevMode === 'valpo' && newMode === 'baires') {
                // GIRO 180°: Buenos Aires (abajo) sube arriba; Valparaíso (arriba) pasa abajo sin desaparecer
                bairesSideGroup.rotation.x = Math.PI;
                gsap.to(flipGroup.rotation, { x: Math.PI, duration: 1.65, ease: "power3.inOut" });
            } else if (prevMode === 'baires' && newMode === 'valpo') {
                // GIRO INVERSO 180°: Valparaíso vuelve arriba; Buenos Aires vuelve abajo
                bairesSideGroup.rotation.x = Math.PI;
                gsap.to(flipGroup.rotation, { x: 0, duration: 1.65, ease: "power3.inOut" });
            } else if (prevMode === 'valpo' && newMode === 'fusion') {
                // PLEGADO: Valparaíso queda arriba y Buenos Aires sube 180° desde abajo para unirse
                gsap.to(flipGroup.rotation, { x: 0, duration: 1.4, ease: "power3.inOut" });
                gsap.to(bairesSideGroup.rotation, { x: 0, duration: 1.5, ease: "expo.inOut" });
            } else if (prevMode === 'fusion' && newMode === 'valpo') {
                // DESPLIEGUE: Buenos Aires vuelve a abrirse 180° hacia abajo
                gsap.to(flipGroup.rotation, { x: 0, duration: 1.4, ease: "power3.inOut" });
                gsap.to(bairesSideGroup.rotation, { x: Math.PI, duration: 1.5, ease: "expo.inOut" });
            } else if (prevMode === 'baires' && newMode === 'fusion') {
                // PLEGADO DESDE BS. AS.: Buenos Aires permanece arriba (flip + ba = 2*PI) mientras Valparaíso sube desde abajo
                gsap.to(flipGroup.rotation, { x: 0, duration: 1.5, ease: "expo.inOut" });
                gsap.to(bairesSideGroup.rotation, {
                    x: Math.PI * 2,
                    duration: 1.5,
                    ease: "expo.inOut",
                    onComplete: () => { bairesSideGroup.rotation.x = 0; }
                });
            } else if (prevMode === 'fusion' && newMode === 'baires') {
                // DESPLIEGUE HACIA BS. AS.: Buenos Aires queda arriba mientras Valparaíso baja 180° hacia abajo
                bairesSideGroup.rotation.x = Math.PI * 2;
                gsap.to(flipGroup.rotation, { x: Math.PI, duration: 1.5, ease: "expo.inOut" });
                gsap.to(bairesSideGroup.rotation, { x: Math.PI, duration: 1.5, ease: "expo.inOut" });
            }

            // Coreografía de cámara: toma ligera distancia lateral para apreciar el giro completo de ambos lados y vuelve a encuadrar
            if (!isAbstract) {
                gsap.to(controls.target, { x: 0, y: 0, z: 0, duration: 1.65, ease: "power3.inOut" });
                const tlMapCam = gsap.timeline({
                    onComplete: () => { isFlipping = false; controls.enabled = true; }
                });
                tlMapCam
                    .to(camera.position, { x: 160, y: 680, z: 540, duration: 0.75, ease: "power2.out" })
                    .to(camera.position, { x: 0, y: 980, z: 35, duration: 0.95, ease: "power3.inOut" });
            } else if (activeScenario) {
                isFlipping = false;
                const s = DATASETS[territoryMode].scenarios[activeScenario];
                focusCameraOn(s.x, s.z, 'scenario');
            } else {
                gsap.to(controls.target, { x: 0, y: 0, z: 0, duration: 1.65, ease: "power3.inOut" });
                const tlFlipCam = gsap.timeline({
                    onComplete: () => { isFlipping = false; controls.enabled = true; }
                });
                tlFlipCam
                    .to(camera.position, { x: 150, y: 210, z: 1020, duration: 0.75, ease: "power2.out" })
                    .to(camera.position, { x: 0, y: getRestingCameraY(), z: 870, duration: 0.95, ease: "power3.inOut" });
            }
        }
    }

    document.querySelectorAll('.territory-btn').forEach(btn => {
        btn.addEventListener('click', function (e) {
            e.preventDefault();
            if (isIntroPlaying) return;
            switchTerritoryMode(this.dataset.territory);
        });
    });

    if (btnMirrorSide) {
        btnMirrorSide.addEventListener('click', (e) => {
            e.preventDefault();
            if (isIntroPlaying) return;

            if (territoryMode === 'fusion') {
                fusionSplitVisual = !fusionSplitVisual;
                updateHemisphereVisibility();
                setWaveHighlight(highlightedCornerId, highlightedBaseLine);
            } else {
                showOppositeSide = !showOppositeSide;
                updateHemisphereVisibility();
            }
        });
    }

    // =========================================================================
    // BUCLE PRINCIPAL DE ANIMACIÓN Y DETECCIÓN DE CURSOR EN AMBOS LADOS
    // =========================================================================
    function animate() {
        requestAnimationFrame(animate);

        const elapsed = clock.getElapsedTime();

        if (isAbstract && !hoveredTarget && !isFlipping) {
            mainGroup.rotation.y += 0.00095;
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

            if (!detectedHit && !detectedWave && !isAbstract) {
                const mapIntersects = raycaster.intersectObject(plane);
                if (mapIntersects.length > 0) {
                    detectedHit = plane;
                }
            }
        }

        const defaultDotScale = isLightMode ? 1.25 : 1.0;

        if (detectedHit) {
            const ud = detectedHit.userData;

            if (hoveredTarget !== detectedHit) {
                if (hoveredTarget && hoveredTarget.userData && (hoveredTarget.userData.type === 'corner' || hoveredTarget.userData.type === 'scenario')) {
                    gsap.to(hoveredTarget.userData.dotMesh.scale, { x: defaultDotScale, y: defaultDotScale, z: defaultDotScale, duration: 0.3, ease: "power2.out" });
                }

                hoveredTarget = detectedHit;
                container.style.cursor = 'pointer';

                if (ud.type === 'corner' || ud.type === 'scenario') {
                    gsap.to(ud.dotMesh.scale, { x: 2.9, y: 2.9, z: 2.9, duration: 0.35, ease: "back.out(2)" });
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
                if (hoveredTarget && hoveredTarget.userData && (hoveredTarget.userData.type === 'corner' || hoveredTarget.userData.type === 'scenario')) {
                    gsap.to(hoveredTarget.userData.dotMesh.scale, { x: defaultDotScale, y: defaultDotScale, z: defaultDotScale, duration: 0.3, ease: "power2.out" });
                }
                hoveredTarget = detectedWave;

                // Si la onda pertenece a la ciudad superior enfocada (o estamos en Fusión), agranda su nodo superior
                if (territoryMode === 'fusion' || ud.city === territoryMode) {
                    const originNode = cornerNodes[ud.cornerId];
                    if (originNode && originNode.dot) {
                        gsap.to(originNode.dot.scale, { x: 2.3, y: 2.3, z: 2.3, duration: 0.3, ease: "power2.out" });
                    }
                }

                setWaveHighlight(ud.cornerId, detectedWave);
                renderCornerTooltip(ud.cornerId, 'wave', ud.targetCornerId, ud.city);
            }
        } else {
            if (hoveredTarget) {
                for (let k in cornerNodes) {
                    gsap.to(cornerNodes[k].dot.scale, { x: defaultDotScale, y: defaultDotScale, z: defaultDotScale, duration: 0.3, ease: "power2.out" });
                }
                for (let k in scenarioObjects) {
                    gsap.to(scenarioObjects[k].dot.scale, { x: 1, y: 1, z: 1, duration: 0.3, ease: "power2.out" });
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
    // INTERACCIONES DEL PANEL IZQUIERDO
    // =========================================================================
    const speedSlider = document.getElementById('speed-slider');
    speedSlider.addEventListener('input', (e) => { globalSpeed = parseFloat(e.target.value); });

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

            this.classList.toggle('active');
            const isActivating = this.classList.contains('active');
            let focusX = 0, focusZ = 0;

            if (activeScenario) {
                activeScenario = null;
                document.querySelectorAll('.scenario-btn').forEach(b => b.classList.remove('active'));
                for (let sKey in scenarioObjects) {
                    scenarioObjects[sKey].dot.visible = false;
                }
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

            const wasActive = this.classList.contains('active');

            document.querySelectorAll('.corner-btn, .friction-btn, .scenario-btn').forEach(b => b.classList.remove('active'));
            for (let key in frictions) {
                frictions[key] = false;
                toggleFrictionRing(key, false);
            }
            for (let sKey in scenarioObjects) {
                scenarioObjects[sKey].dot.visible = false;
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

                scenarioObjects[id].dot.visible = true;
                focusCameraOn(s.x, s.z, 'scenario');
            }

            generateThreads(true);
        });
    });

    btnConcreto.addEventListener('click', (e) => {
        e.preventDefault();
        if (isIntroPlaying) return;
        isAbstract = !isAbstract;

        gsap.killTweensOf(camera.position);
        gsap.killTweensOf(controls.target);
        gsap.killTweensOf(mainGroup.rotation);
        gsap.killTweensOf(concretoGroup.position);
        gsap.killTweensOf([cadMatValpo, cadSubMatValpo, cadMatBaires, cadSubMatBaires]);
        controls.enabled = false;

        updateConcretoButtonStyles();
        syncMapBlocksForMode();
        updateHemisphereVisibility();

        const mainOp = isLightMode ? 0.88 : 0.82;
        const subOp = isLightMode ? 0.45 : 0.38;
        const lblOp = isLightMode ? 0.92 : 0.88;

        if (typeof gsap !== 'undefined') {
            if (!isAbstract) {
                concretoGroup.visible = true;
                concretoGroup.position.y = -30;

                gsap.to(camera.position, {
                    x: 0, y: 980, z: 35,
                    duration: 2.3,
                    ease: "power3.inOut",
                    onComplete: () => { controls.enabled = true; }
                });
                gsap.to(controls.target, { x: 0, y: 0, z: 0, duration: 2.3, ease: "power3.inOut" });
                gsap.to(mainGroup.rotation, { y: 0, duration: 1.9, ease: "power3.inOut" });
                gsap.to(concretoGroup.position, { y: 0, duration: 1.5, ease: "expo.out" });

                const fMult = territoryMode === 'fusion' ? 0.72 : 1.0;
                gsap.to(cadMatValpo, { opacity: mainOp * fMult, duration: 1.4, ease: "power2.out" });
                gsap.to(cadSubMatValpo, { opacity: subOp * fMult, duration: 1.4, ease: "power2.out" });
                gsap.to(cadMatBaires, { opacity: mainOp * (territoryMode === 'fusion' ? 0.82 : 1.0), duration: 1.4, ease: "power2.out" });
                gsap.to(cadSubMatBaires, { opacity: subOp * (territoryMode === 'fusion' ? 0.82 : 1.0), duration: 1.4, ease: "power2.out" });

                mapLabelPlanesValpo.forEach(m => gsap.to(m.material, { opacity: territoryMode === 'fusion' ? lblOp * 0.65 : lblOp, duration: 1.4 }));
                mapLabelPlanesBaires.forEach(m => gsap.to(m.material, { opacity: territoryMode === 'fusion' ? lblOp * 0.85 : lblOp, duration: 1.4 }));

                tooltip.classList.remove('visible');
            } else {
                gsap.to(camera.position, {
                    x: 0, y: getRestingCameraY(), z: 870,
                    duration: 1.9,
                    ease: "power3.inOut",
                    onComplete: () => { controls.enabled = true; }
                });
                gsap.to(controls.target, { x: 0, y: 0, z: 0, duration: 1.9, ease: "power3.inOut" });
                gsap.to(concretoGroup.position, { y: -30, duration: 1.0, ease: "power2.in" });

                mapLabelPlanesValpo.forEach(m => gsap.to(m.material, { opacity: 0, duration: 0.75 }));
                mapLabelPlanesBaires.forEach(m => gsap.to(m.material, { opacity: 0, duration: 0.75 }));
                gsap.to([cadMatValpo, cadSubMatValpo, cadMatBaires, cadSubMatBaires], {
                    opacity: 0,
                    duration: 0.85,
                    onComplete: () => { concretoGroup.visible = false; }
                });
            }
        }
    });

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
