import { defs } from "./examples/common.js";

// Now everything is loaded from tiny-graphics.js and its helper files. An object "tiny" wraps its contents, along
// with "defs" for wrapping some additional utilities included in common.js.

// ******************** Before selecting which demo we want to display, we have to load its code. If this page is hosted
// on the internet, the demo's class can be injected right here by the server.
//
// In this case, it's not, so you'll instead Load demos from files in your directory and copy them into "defs."

const Minimal_Webgl_Demo = defs.Minimal_Webgl_Demo;
import {
  Axes_Viewer,
  Axes_Viewer_Test_Scene,
  Matrix_Game,
} from "./examples/axes-viewer.js";
import { Demonstration } from "./examples/demonstration.js";
import { Inertia_Demo, Collision_Demo } from "./examples/collisions-demo.js";
import { Many_Lights_Demo } from "./examples/many-lights-demo.js";
import { Obj_File_Demo } from "./examples/obj-file-demo.js";
import { Parametric_Surfaces } from "./examples/parametric-surfaces.js";
import { Scene_To_Texture_Demo } from "./examples/scene-to-texture-demo.js";
import { Text_Demo } from "./examples/text-demo.js";
import { Ocean_Scene } from "./ocean.js";
import {
  Transforms_Sandbox_Base,
  Transforms_Sandbox,
} from "./examples/transforms-sandbox.js";

import { Otter } from "./otter.js";
import { Otter_Test } from "./otter-test.js";
import { Otter_model_test } from "./otter-model-test.js";
import { Kelp } from "./kelp.js";
import { Ocean_Kelp_Scene } from "./ocean-kelp.js";
import { Shell } from "./shell.js";

Object.assign(
  defs,
  { Minimal_Webgl_Demo },
  { Axes_Viewer, Axes_Viewer_Test_Scene, Matrix_Game },
  { Demonstration },
  { Inertia_Demo, Collision_Demo },
  { Many_Lights_Demo },
  { Obj_File_Demo },
  { Parametric_Surfaces },
  { Scene_To_Texture_Demo },
  { Text_Demo },
  { Transforms_Sandbox_Base, Transforms_Sandbox },
  { Otter },
  { Otter_Test },
  { Ocean_Scene },
  { Kelp },
  { Ocean_Kelp_Scene },
  { Shell }
);

// ******************** SELECT THE DEMO TO DISPLAY:

let scenes = { 1: Otter, 2: Otter_Test, 3: Ocean_Scene, 4: Kelp, 5: Otter_model_test, 6: Ocean_Kelp_Scene, 7: Shell };
const scene_selector = (i) => scenes[i];

const main_scene = Otter; // default
const additional_scenes = [];

export { main_scene, scene_selector, additional_scenes, defs };
