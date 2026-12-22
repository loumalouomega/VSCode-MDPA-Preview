import { defineConfig } from 'vitepress'

const repo = 'https://github.com/loumalouomega/VSCode-MDPA-Preview'
const marketplace =
  'https://marketplace.visualstudio.com/items?itemName=kratos-multiphysics.vscode-mdpa'

// https://vitepress.dev/reference/site-config
export default defineConfig({
  title: 'Kratos MDPA Preview',
  description:
    'Preview, organize, and manage Kratos Multiphysics .mdpa model-part files: a 3D mesh viewer with a navigable ModelPart/SubModelPart outline and toggleable layers.',
  lang: 'en-US',

  // i18n (roadmap item 15): English remains the source of every page; the
  // es locale carries the full guide translation (62/62 pages) plus the
  // generated reference pages under /es/reference/.
  locales: {
    root: { label: 'English', lang: 'en-US' },
    es: {
      label: 'Español',
      lang: 'es-ES',
      title: 'Kratos MDPA Preview',
      description:
        'Previsualice, organice y gestione archivos .mdpa de Kratos Multiphysics: un visor 3D de malla con un esquema navegable de ModelPart/SubModelPart y capas activables.',
      themeConfig: {
        nav: [
          { text: 'Primeros pasos', link: '/es/guide/getting-started' },
          { text: 'Idiomas', link: '/es/guide/languages' },
          { text: 'Marketplace', link: marketplace }
        ],
        sidebar: {
          '/es/guide/': [
            {
              text: 'Guía',
              collapsed: false,
              items: [
                { text: 'Primeros pasos', link: '/es/guide/getting-started' },
                { text: 'Idiomas', link: '/es/guide/languages' },
                { text: 'Abrir una vista previa', link: '/es/guide/opening-a-preview' },
                { text: 'El visor 3D y el esquema', link: '/es/guide/viewer-outline' },
                { text: 'Calidad de malla', link: '/es/guide/mesh-quality' },
                { text: 'Reproducción de series temporales', link: '/es/guide/timeline' },
                { text: 'Exportación de capturas', link: '/es/guide/screenshot-export' },
                { text: 'La cinta', link: '/es/guide/ribbon' },
                { text: 'Comparar en dividido', link: '/es/guide/compare-split' },
                { text: 'Combinaciones de casos de carga y envolventes', link: '/es/guide/load-combinations' },
                { text: 'Vista de volumen', link: '/es/guide/volume-view' },
                { text: 'Flujo recuperado', link: '/es/guide/recovered-flux' },
                { text: 'Secciones de lámina y ejes locales', link: '/es/guide/shell-sections' },
                { text: 'Referencia de ajustes', link: '/es/guide/settings' },
                { text: 'Editor de nodos Flowgraph', link: '/es/guide/flowgraph' },
                { text: 'Animación de modos y resultados complejos', link: '/es/guide/mode-animation' },
                { text: 'Tamaño de malla', link: '/es/guide/mesh-size' },
                { text: 'Renderizado headless', link: '/es/guide/headless-rendering' },
                { text: 'Contratos para embebedores', link: '/es/guide/embedder-contracts' },
                { text: 'Análisis de malla y herramientas de regiones', link: '/es/guide/mesh-analysis' },
                { text: 'Sincronización con GiDInterface', link: '/es/guide/gidinterface-sync' },
                { text: 'Archivos de posproceso GiD', link: '/es/guide/gid-postprocess' },
                { text: 'Vistas previas vinculadas', link: '/es/guide/linked-previews' },
                { text: 'Vistas de simetría', link: '/es/guide/symmetry-views' },
                { text: 'Normales de cara', link: '/es/guide/face-normals' },
                { text: 'Transformación por lote', link: '/es/guide/batch-transform' },
                { text: 'Informe de exportación y procedencia', link: '/es/guide/export-report' },
                { text: 'Grabar GIFs y videos', link: '/es/guide/video-recording' },
                { text: 'Gráfico a lo largo del tiempo', link: '/es/guide/time-series-plot' },
                { text: 'Túnel de viento virtual', link: '/es/guide/virtual-wind-tunnel' },
                { text: 'Integrales de campo', link: '/es/guide/field-integrals' },
                { text: 'Presets de gráficos', link: '/es/guide/plot-presets' },
                { text: 'Modelos de orden reducido', link: '/es/guide/reduced-order-models' },
                { text: 'Capas de vista', link: '/es/guide/view-layers' },
                { text: 'Análisis multi-etapa', link: '/es/guide/multi-stage' },
                { text: 'Desarrollo', link: '/es/guide/development' },
                { text: 'Streamlines', link: '/es/guide/streamlines' },
                { text: 'Balance de flujo', link: '/es/guide/flow-balance' },
                { text: 'Visualización de campos', link: '/es/guide/field-visualization' },
                { text: 'Vista previa VTK / de malla', link: '/es/guide/vtk-preview' },
                { text: 'Backend de renderizado (experimental)', link: '/es/guide/renderer' },
                { text: 'Elementos esfera / partícula', link: '/es/guide/sphere-elements' },
                { text: 'Tabla de datos y exportación CSV', link: '/es/guide/data-table' },
                { text: 'Vista dividida', link: '/es/guide/split-view' },
                { text: 'Contacto estructural', link: '/es/guide/contact' },
                { text: 'Resumen de encabezado', link: '/es/guide/header-summary' },
                { text: 'Navegación y orientación', link: '/es/guide/navigation' },
                { text: 'Casos OpenFOAM', link: '/es/guide/openfoam' },
                { text: 'Simulaciones acopladas (FSI y CoSimulation)', link: '/es/guide/coupled-simulations' },
                { text: 'Servidor MCP', link: '/es/guide/mcp' },
                { text: 'Remallado MMG y división por level set', link: '/es/guide/mmg-remeshing' },
                { text: 'Elementos viga / línea', link: '/es/guide/beam-elements' },
                { text: 'Optimización estructural', link: '/es/guide/optimization' },
                { text: 'CAD, glTF e IGA', link: '/es/guide/cad-import-export' },
                { text: 'Conjuntos de selección y autoría de Properties', link: '/es/guide/selection' },
                { text: 'Autorar tipos de problema (Python)', link: '/es/guide/problemtype-python' },
                { text: 'Ejecutar un caso', link: '/es/guide/running-a-case' },
                { text: 'Gráficos científicos y posproceso FEM', link: '/es/guide/scientific-plots' },
                { text: 'Línea de comandos', link: '/es/guide/command-line' },
                { text: 'Ejecutar simulaciones Kratos', link: '/es/guide/simulation' },
                { text: 'Autorar tipos de problema (JavaScript)', link: '/es/guide/problemtype-authoring' },
                { text: 'Edición de malla e historial', link: '/es/guide/mesh-editing' }
              ]
            }
          ],
          '/es/reference/': [
            {
              text: 'Referencia',
              collapsed: false,
              items: [
                { text: 'Comandos', link: '/es/reference/commands' },
                { text: 'Operaciones', link: '/es/reference/operations' },
                { text: 'Herramientas MCP', link: '/es/reference/tools' }
              ]
            },
            {
              text: 'Tipos de problema',
              collapsed: false,
              items: [
                { text: 'Structural', link: '/es/reference/problemtypes/structural' },
                { text: 'GeoMechanics', link: '/es/reference/problemtypes/geomechanics' },
                { text: 'Fluid', link: '/es/reference/problemtypes/fluid' },
                { text: 'Compressible Fluid', link: '/es/reference/problemtypes/compressibleFluid' },
                { text: 'Embedded Fluid', link: '/es/reference/problemtypes/embeddedFluid' },
                { text: 'RANS', link: '/es/reference/problemtypes/rans' },
                { text: 'Two Fluids', link: '/es/reference/problemtypes/twoFluids' },
                { text: 'Free Surface', link: '/es/reference/problemtypes/freeSurface' },
                { text: 'Potential Flow', link: '/es/reference/problemtypes/potentialFlow' },
                { text: 'Shallow Water', link: '/es/reference/problemtypes/shallowWater' },
                { text: 'Convection Diffusion', link: '/es/reference/problemtypes/convectionDiffusion' },
                { text: 'Buoyancy', link: '/es/reference/problemtypes/buoyancy' },
                { text: 'Conjugate Heat Transfer', link: '/es/reference/problemtypes/conjugateHeatTransfer' },
                { text: 'Thermo-Mechanical', link: '/es/reference/problemtypes/thermoMechanical' },
                { text: 'FSI', link: '/es/reference/problemtypes/fsi' },
                { text: 'CoSimulation', link: '/es/reference/problemtypes/cosim' },
                { text: 'ROM Structural', link: '/es/reference/problemtypes/romStructural' },
                { text: 'ROM Thermal', link: '/es/reference/problemtypes/romThermal' },
                { text: 'ROM Fluid', link: '/es/reference/problemtypes/romFluid' },
                { text: 'ROM Potential Flow', link: '/es/reference/problemtypes/romPotentialFlow' },
                { text: 'Optimization', link: '/es/reference/problemtypes/optimization' },
                { text: 'DEM', link: '/es/reference/problemtypes/dem' },
                { text: 'MPM', link: '/es/reference/problemtypes/mpm' },
                { text: 'Flowgraph', link: '/es/reference/problemtypes/flowgraph' }
              ]
            }
          ]
        },
        socialLinks: [{ icon: 'github', link: repo }],
        editLink: {
          pattern:
            'https://github.com/loumalouomega/VSCode-MDPA-Preview/edit/master/doc/:path',
          text: 'Editar esta página en GitHub'
        },
        footer: {
          message: 'Publicado bajo la licencia GNU AGPL-3.0-o-posterior.',
          copyright: 'Kratos Multiphysics'
        }
      }
    }
  },

  // Deployed as a GitHub *project page* at
  // https://loumalouomega.github.io/VSCode-MDPA-Preview/
  base: '/VSCode-MDPA-Preview/',
  cleanUrls: true,
  lastUpdated: true,

  head: [
    [
      'link',
      {
        rel: 'icon',
        href: 'https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/icon.png'
      }
    ]
  ],

  themeConfig: {
    logo: 'https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/icon.png',

    nav: [
      { text: 'Getting Started', link: '/guide/getting-started' },
      { text: 'Languages', link: '/guide/languages' },
      {
        text: 'Features',
        items: [
          { text: 'The 3D Viewer & Outline', link: '/guide/viewer-outline' },
          { text: 'Header Summary', link: '/guide/header-summary' },
          { text: 'Mesh Quality', link: '/guide/mesh-quality' },
          { text: 'Mesh Size', link: '/guide/mesh-size' },
          { text: 'Mesh Analysis', link: '/guide/mesh-analysis' },
          { text: 'Field Visualization', link: '/guide/field-visualization' },
          { text: 'Sphere / Particle Elements', link: '/guide/sphere-elements' },
          { text: 'Beam / Line Elements', link: '/guide/beam-elements' },
          { text: 'Shell Sections & Local Axes', link: '/guide/shell-sections' },
          { text: 'Volume View', link: '/guide/volume-view' },
          { text: 'Face Normals', link: '/guide/face-normals' },
          { text: 'Field Integrals', link: '/guide/field-integrals' },
          { text: 'Streamlines', link: '/guide/streamlines' },
          { text: 'Flow Balance', link: '/guide/flow-balance' },
          { text: 'Mode Animation', link: '/guide/mode-animation' },
          { text: 'Recovered Flux', link: '/guide/recovered-flux' },
          { text: 'Data Table & CSV', link: '/guide/data-table' },
          { text: 'Plot Over Time', link: '/guide/time-series-plot' },
          { text: 'Scientific Plot Builder', link: '/guide/scientific-plots' },
          { text: 'Plot Presets', link: '/guide/plot-presets' },
          { text: 'GiD Postprocess', link: '/guide/gid-postprocess' },
          { text: 'OpenFOAM Cases', link: '/guide/openfoam' },
          { text: 'Mesh Editing & History', link: '/guide/mesh-editing' },
          { text: 'Batch Transform', link: '/guide/batch-transform' },
          { text: 'Export Report & Provenance', link: '/guide/export-report' },
          { text: 'Selection & Properties', link: '/guide/selection' },
          { text: 'View Layers', link: '/guide/view-layers' },
          { text: 'Symmetry Views', link: '/guide/symmetry-views' },
          { text: 'MMG Remesh & Level-set', link: '/guide/mmg-remeshing' },
          { text: 'Navigation & Orientation', link: '/guide/navigation' },
          { text: 'Command Line', link: '/guide/command-line' },
          { text: 'Embedder Contracts', link: '/guide/embedder-contracts' },
          { text: 'Screenshot Export', link: '/guide/screenshot-export' },
          { text: 'Split View', link: '/guide/split-view' },
          { text: 'Linked Previews', link: '/guide/linked-previews' },
          { text: 'Compare in Split', link: '/guide/compare-split' },
          { text: 'Recording a Video', link: '/guide/video-recording' },
          { text: 'Headless Rendering', link: '/guide/headless-rendering' },
          { text: 'Rendering Backend', link: '/guide/renderer' },
          { text: 'Settings Reference', link: '/guide/settings' }
        ]
      },
      {
        text: 'Simulation',
        items: [
          { text: 'Running Kratos Simulations', link: '/guide/simulation' },
          { text: 'Running a Case', link: '/guide/running-a-case' },
          { text: 'Contact', link: '/guide/contact' },
          { text: 'Multi-Stage Analyses', link: '/guide/multi-stage' },
          { text: 'Coupled Simulations', link: '/guide/coupled-simulations' },
          { text: 'Virtual Wind Tunnel', link: '/guide/virtual-wind-tunnel' },
          { text: 'Structural Optimization', link: '/guide/optimization' },
          { text: 'Reduced-Order Models', link: '/guide/reduced-order-models' },
          { text: 'MCP Server', link: '/guide/mcp' },
          { text: 'Flowgraph Node Editor', link: '/guide/flowgraph' },
          { text: 'Authoring Problemtypes (JS)', link: '/guide/problemtype-authoring' },
          { text: 'Authoring Problemtypes (Python)', link: '/guide/problemtype-python' },
          { text: 'Syncing with GiDInterface', link: '/guide/gidinterface-sync' }
        ]
      },
      {
        text: 'Formats',
        items: [
          { text: 'VTK / Mesh Preview', link: '/guide/vtk-preview' },
          { text: 'Time-series Playback', link: '/guide/timeline' }
        ]
      },
      {
        text: 'Reference',
        items: [
          { text: 'Commands', link: '/reference/commands' },
          { text: 'Operations', link: '/reference/operations' },
          { text: 'MCP Tools', link: '/reference/tools' },
          { text: 'Structural Problemtype', link: '/reference/problemtypes/structural' },
          { text: 'Fluid Problemtype', link: '/reference/problemtypes/fluid' }
        ]
      },
      {
        text: 'Project',
        items: [
          { text: 'Development', link: '/guide/development' },
          { text: 'UI Design System', link: '/ui-design-system' },
          { text: 'Roadmap', link: '/roadmap' }
        ]
      },
      { text: 'Marketplace', link: marketplace }
    ],

    sidebar: {
      '/guide/': [
        {
          text: 'Guide',
          collapsed: false,
          items: [
            { text: 'Getting Started', link: '/guide/getting-started' },
            { text: 'Opening a Preview', link: '/guide/opening-a-preview' }
          ]
        },
        {
          text: 'Features',
          collapsed: false,
          items: [
            { text: 'The 3D Viewer & Outline', link: '/guide/viewer-outline' },
          { text: 'Header Summary', link: '/guide/header-summary' },
            { text: 'Mesh Quality', link: '/guide/mesh-quality' },
            { text: 'Mesh Size', link: '/guide/mesh-size' },
            { text: 'Mesh Analysis', link: '/guide/mesh-analysis' },
            { text: 'Field Visualization', link: '/guide/field-visualization' },
            { text: 'Sphere / Particle Elements', link: '/guide/sphere-elements' },
            { text: 'Beam / Line Elements', link: '/guide/beam-elements' },
            { text: 'Shell Sections & Local Axes', link: '/guide/shell-sections' },
            { text: 'Volume View', link: '/guide/volume-view' },
            { text: 'Face Normals', link: '/guide/face-normals' },
            { text: 'Field Integrals', link: '/guide/field-integrals' },
            { text: 'Streamlines', link: '/guide/streamlines' },
            { text: 'Flow Balance', link: '/guide/flow-balance' },
            { text: 'Mode Animation', link: '/guide/mode-animation' },
            { text: 'Recovered Flux', link: '/guide/recovered-flux' },
            { text: 'Data Table & CSV', link: '/guide/data-table' },
            { text: 'Plot Over Time', link: '/guide/time-series-plot' },
            { text: 'Scientific Plot Builder', link: '/guide/scientific-plots' },
          { text: 'Plot Presets', link: '/guide/plot-presets' },
            { text: 'GiD Postprocess', link: '/guide/gid-postprocess' },
          { text: 'OpenFOAM Cases', link: '/guide/openfoam' },
          { text: 'CAD, glTF & IGA', link: '/guide/cad-import-export' },
            { text: 'Mesh Editing & History', link: '/guide/mesh-editing' },
          { text: 'Batch Transform', link: '/guide/batch-transform' },
            { text: 'Export Report & Provenance', link: '/guide/export-report' },
            { text: 'Selection & Properties', link: '/guide/selection' },
            { text: 'View Layers', link: '/guide/view-layers' },
            { text: 'Symmetry Views', link: '/guide/symmetry-views' },
            { text: 'MMG Remesh & Level-set', link: '/guide/mmg-remeshing' },
            { text: 'Navigation & Orientation', link: '/guide/navigation' },
            { text: 'Command Line', link: '/guide/command-line' },
            { text: 'Screenshot Export', link: '/guide/screenshot-export' },
            { text: 'Split View', link: '/guide/split-view' },
            { text: 'Linked Previews', link: '/guide/linked-previews' },
          { text: 'Compare in Split', link: '/guide/compare-split' },
            { text: 'Recording a Video', link: '/guide/video-recording' },
            { text: 'Headless Rendering', link: '/guide/headless-rendering' },
            { text: 'Rendering Backend', link: '/guide/renderer' },
            { text: 'Settings Reference', link: '/guide/settings' }
          ]
        },
        {
          text: 'Simulation',
          collapsed: false,
          items: [
            { text: 'Running Kratos Simulations', link: '/guide/simulation' },
            { text: 'Running a Case', link: '/guide/running-a-case' },
            { text: 'Contact', link: '/guide/contact' },
            { text: 'Multi-Stage Analyses', link: '/guide/multi-stage' },
            { text: 'Coupled Simulations', link: '/guide/coupled-simulations' },
          { text: 'Virtual Wind Tunnel', link: '/guide/virtual-wind-tunnel' },
            { text: 'Structural Optimization', link: '/guide/optimization' },
            { text: 'Reduced-Order Models', link: '/guide/reduced-order-models' },
            { text: 'MCP Server', link: '/guide/mcp' },
            { text: 'Flowgraph Node Editor', link: '/guide/flowgraph' },
            { text: 'Authoring Problemtypes (JS)', link: '/guide/problemtype-authoring' },
            { text: 'Authoring Problemtypes (Python)', link: '/guide/problemtype-python' },
            { text: 'Syncing with GiDInterface', link: '/guide/gidinterface-sync' }
          ]
        },
        {
          text: 'Formats',
          collapsed: false,
          items: [
            { text: 'VTK / Mesh Preview', link: '/guide/vtk-preview' },
            { text: 'Time-series Playback', link: '/guide/timeline' }
          ]
        },
        {
          text: 'Contributing',
          collapsed: false,
          items: [{ text: 'Development', link: '/guide/development' }]
        }
      ]
    },

    socialLinks: [{ icon: 'github', link: repo }],

    editLink: {
      pattern:
        'https://github.com/loumalouomega/VSCode-MDPA-Preview/edit/master/doc/:path',
      text: 'Edit this page on GitHub'
    },

    search: { provider: 'local' },

    footer: {
      message: 'Released under the GNU AGPL-3.0-or-later License.',
      copyright: 'Kratos Multiphysics'
    }
  }
})
