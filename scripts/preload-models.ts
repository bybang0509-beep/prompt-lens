import { preloadLocalModels } from "../server/local-vision.js";

console.log("Preloading Florence-2-base and Opus-MT EN->ZH models...");
await preloadLocalModels();
console.log("Local vision & translation models preloaded successfully.");
