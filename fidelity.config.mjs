export default {
  reference: {
    nodeId: "1:1",
    name: "弹珠机大师",
    image: "fidelity/reference/figma.png",
    designWidth: 390,
    designHeight: 800,
    source: "Local codegen snapshot",
  },
  actual: {
    url: "http://127.0.0.1:5174",
    selector: ".arcade",
    mappingAttribute: "data-node-id",
    fullPageImage: "fidelity/captures/actual.png",
    metrics: "fidelity/captures/actual-metrics.json",
    assetDirectory: "public",
    waitForSelector: "#insert:enabled",
    stabilityMs: 500,
    timeout: 30000,
  },
  mapping: {
    minimumNodes: 12,
    
    bindings: [],
    suggestions: {
      enabled: true,
      limit: 30,
      candidateLimit: 1500,
      minConfidence: 0.45,
    },
  },
  designContract: {
    tree: "design/arcade.snapshot.json",
    spec: "figma-node-spec.json",
    specs: ["design/arcade.snapshot.json", "design/shop.snapshot.json"],
    referenceMeta: "fidelity/reference/figma.png.meta.json",
    autoStructure: true,
    strictVisualTypes: ["Image", "Vector", "Rectangle"],
    dynamicNodeIds: [],
    interactiveNodeIds: [],
    componentMinimumMappedNodes: [],
    criticalAssets: [],
  },
  localization: {
    components: [],
    requiredNodes: [],
    expectedTransparentAssetIds: [],
    alignments: [],
    geometry: {},
    trials: { enabled: false, limit: 3, maxShift: 12, minimumGain: 0.1 },
  },
  detectors: [],
  outputDir: "fidelity-report",
  allowedFonts: ["PingFang SC", "YYNumber 2.0"],
};





