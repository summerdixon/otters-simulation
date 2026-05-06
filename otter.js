import { tiny, defs } from "./examples/common.js";

// Pull these names into this module's scope for convenience:
const { vec3, vec4, color, Mat4, Shape, Material, Shader, Texture, Component } =
  tiny;

import { LEFT_ARM, RIGHT_ARM, Otter_Model } from "./otter-model.js";
import {
  Ocean_Grid,
  Ocean_Shader,
  Caustic_Seabed_Shader,
  gerstner_height,
} from "./ocean.js";

import { Shell_Particle, Shell_Shard } from "./shell.js";
import { Kelp_Forest } from "./ocean-kelp.js";
import { Sun_Halo_Shader } from "./shell.js";
import { drift_spline, Curve_shape } from "./spline.js";

const otter_states = {
  IDLE: 0,
  GRAB_SHELL: 1,
  MOVE_SHELL_OVER_CHEST: 2,
  BREAK_SHELL: 3,
  SHELL_SHATTERS: 4,
  EAT_OYSTER: 5,
};

const scene_states = {
  IDLE: 0,
  DAY: 1,
  SUNSET: 2,
  NIGHT: 3,
};

export const Otter_base = (defs.Otter_base = class Otter_base extends (
  Component
) {
  init() {
    console.log("init");

    this.WORLD_HALF_SIZE = 40;
    this.GROUND_Y = 0.0;
    this.SKY_RADIUS = 140;
    this.CAMERA_MIN_Y = this.GROUND_Y + 1.5;
    this.CAMERA_MARGIN = 1.0;

    // Ocean wave parameters
    this.waves = [
      { amp: 1.2, freq: 0.22, speed: 0.8, steep: 0.5, dir: [1.0, 0.2] },
      { amp: 0.8, freq: 0.35, speed: 1.1, steep: 0.4, dir: [-0.7, 0.7] },
      { amp: 0.5, freq: 0.5, speed: 1.4, steep: 0.3, dir: [0.5, -0.5] },
      { amp: 0.3, freq: 0.7, speed: 1.8, steep: 0.2, dir: [0.2, 1.0] },
    ];

    this.ocean_shader = new Ocean_Shader();
    this.phong = new defs.Phong_Shader();
    this.caustic_seabed_shader = new Caustic_Seabed_Shader();

    // shapes
    this.shapes = {
      box: new defs.Cube(),
      ball: new defs.Subdivision_Sphere(4),
      axis: new defs.Axis_Arrows(),
      ocean: new Ocean_Grid(500, 500, 200),
      seabed: new defs.Cube(),
      rock: new defs.Shape_From_File("assets/rock.obj"),
      shell: new defs.Shape_From_File("assets/shell.obj"),
      shard: new Shell_Shard(),
    };

    // materials
    const phong = new defs.Phong_Shader();
    const tex_phong = new defs.Textured_Phong();
    this.materials = {};
    this.materials.plastic = {
      shader: phong,
      ambient: 0.2,
      diffusivity: 1,
      specularity: 0.5,
      color: color(0.9, 0.5, 0.9, 1),
    };
    this.materials.metal = {
      shader: phong,
      ambient: 0.2,
      diffusivity: 1,
      specularity: 1,
      color: color(0.9, 0.5, 0.9, 1),
    };
    this.materials.rgb = {
      shader: tex_phong,
      ambient: 0.5,
      texture: new Texture("assets/rgb.jpg"),
    };
    this.materials.sky = {
      shader: phong,
      ambient: 1.0,
      diffusivity: 0.0,
      specularity: 0.0,
      color: color(0.55, 0.75, 1.0, 1.0),
    };
    this.materials.sun = { 
      shader: phong, 
      ambient: 0.5, 
      diffusivity: 0.2, 
      specularity: 0.0, 
      color: color(0.5, 0.78, 0.55, 0.1) 
    };
    this.materials.sun_halo = { 
      shader: new Sun_Halo_Shader(), 
      color: color(0.9, 2, 0.3, 0.5) 
    };
    this.materials.sunset = {
      shader: tex_phong,
      ambient: 1.0,
      diffusivity: 0.0,
      specularity: 0.0,
      color: color(0, 0, 0, 1),
      texture: new Texture("assets/sunset.png"),
    };
    this.materials.night = {
      shader: tex_phong,
      ambient: 1.0,
      diffusivity: 0.0,
      specularity: 0.0,
      color: color(0, 0, 0, 1),
      texture: new Texture("assets/night-gradient.png"),
    };
    this.materials.fur = {
      shader: phong,
      ambient: 0.08,
      diffusivity: 0.9,
      specularity: 1.0,
      smoothness: 20,
      color: color(0.6, 0.4, 0.2, 1.0),
    };

    this.materials.caustic_sand = { shader: this.caustic_seabed_shader };

    this.ball_location = vec3(1, 1, 1);
    this.ball_radius = 0.25;

    // light
    this.sun_dir = vec4(0.0, 5.0, 7.0, 0.0);
    this.sun_color = color(1, 1, 1, 1);
    this.sun_intensity = 5000;
    this.sun_pos = vec3(20, 20, 20);

    // otter model
    this.otters = [new Otter_Model(), new Otter_Model()];
    this.spline = drift_spline(3, 3);
    this.spline_curve = new Curve_shape((t) => this.spline.get_position(t), 200);

    // shells and shell particles
    this.shell_positions = [];
    this.particles = [];
    this.draw_shells = [];

    // STATE MANAGEMENT

    this.scene_state = scene_states.IDLE;
    this.state_start_time = 0;

    this.otter_state = otter_states.IDLE;
    this.otter_start_grab_shell = 0;
    this.otter_start_break_shell = 0;
    this.otter_start_shatter_shell = 0;
    this.otter_start_eat_oyster = 0;

    this.target_shell_locations = [null, null];
    this.target_end_effectors = [null, null];

    this.kelp_manager = new Kelp_Forest();
    for (let i = 0; i < 100; i++) {
      this.kelp_manager.spawn_kelp();
      // console.log("kelp " + i + " spawned");
    }
  }

  get_ocean_material(t) {
    const w = this.waves;
    return {
      wave_amp: w.map((x) => x.amp),
      wave_freq: w.map((x) => x.freq),
      wave_speed: w.map((x) => x.speed),
      wave_steep: w.map((x) => x.steep),
      wave_dir: w.flatMap((x) => {
        const len = Math.hypot(x.dir[0], x.dir[1]);
        return [x.dir[0] / len, x.dir[1] / len];
      }),
      sun_dir: [0.15, 0.4, -1.0],
      sun_color: [1.0, 0.85, 0.5],
      water_deep: [0.02, 0.14, 0.5],
      water_mid: [0.05, 0.3, 0.75],
    };
  }

  clamp_to_world_xz(p) {
    const L = this.WORLD_HALF_SIZE - this.CAMERA_MARGIN;
    return vec3(
      Math.max(-L, Math.min(L, p[0])),
      p[1],
      Math.max(-L, Math.min(L, p[2])),
    );
  }

  clamp_camera() {
    const view = this.uniforms.camera_inverse;
    if (!view) return;

    const cam_to_world = Mat4.inverse(view);
    const cam_pos = vec3(
      cam_to_world[0][3],
      cam_to_world[1][3],
      cam_to_world[2][3],
    );
    const L = this.WORLD_HALF_SIZE - this.CAMERA_MARGIN;

    const clamped = vec3(
      Math.max(-L, Math.min(L, cam_pos[0])),
      Math.max(this.CAMERA_MIN_Y, cam_pos[1]),
      Math.max(-L, Math.min(L, cam_pos[2])),
    );

    cam_to_world[0][3] = clamped[0];
    cam_to_world[1][3] = clamped[1];
    cam_to_world[2][3] = clamped[2];

    this.uniforms.camera_inverse = Mat4.inverse(cam_to_world);
  }

  render_animation(caller) {
    // Setup -- This part sets up the scene's overall camera matrix, projection matrix, and lights:
    if (!caller.controls) {
      this.animated_children.push(
        (caller.controls = new defs.Movement_Controls({
          uniforms: this.uniforms,
        })),
      );
      caller.controls.add_mouse_controls(caller.canvas);

      const eye = vec3(-2.5, this.GROUND_Y + 4, -12);
      const at = vec3(-2.5, this.GROUND_Y + 2, 0);
      const up = vec3(0, 1, 0);
      const cam = Mat4.look_at(eye, at, up);
      caller.controls.initial_camera_location = cam;
      this.uniforms.camera_inverse = cam;
      const gl = caller.context;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }

    this.uniforms.projection_transform = Mat4.perspective(
      Math.PI / 4,
      caller.width / caller.height,
      0.5,
      this.SKY_RADIUS * 3,
    );

    // *** Lights: *** Values of vector or point lights.  They'll be consulted by
    // the shader when coloring shapes.  See Light's class definition for inputs.
    const t = (this.t = this.uniforms.animation_time / 1000);
    const angle = t * 0.05;

    this.sun_pos = vec3(200*Math.cos(angle), 28, 200*Math.sin(angle));

    this.uniforms.lights = [
      defs.Phong_Shader.light_source(
        vec4(this.sun_pos[0], this.sun_pos[1], this.sun_pos[2], 1.0),
        this.sun_color,
        this.sun_intensity,
      ),
    ];

    // this.shapes.axis.draw(caller, this.uniforms, Mat4.identity(), this.materials.rgb);

    this.clamp_camera();
  }
});

export class Otter extends Otter_base {
  ease(x) {
    const clamped = Math.min(Math.max(x, 0.0), 1.0);
    return clamped * clamped * (3.0 - 2.0 * clamped);
  }

  ease(x) {
    const clamped = Math.min(Math.max(x, 0.0), 1.0);
    return clamped * clamped * (3.0 - 2.0 * clamped);
  }

  get_day_otter_position(index, t) {
    const x = index * -5;
    const z = 0;
    return vec3(x, gerstner_height(x, z, t, this.waves) + 0.5, z);
  }

  get_sunset_drift_transform(index, t, sunset_t) {
    const meet_progress = Math.min(Math.max(sunset_t / 8.0, 0.0), 1.0);
    const group_drift = Math.max(0.0, sunset_t - 8.0);

    const day_position = this.get_day_otter_position(index, t);
    const center_x = -2.5 + group_drift * 0.4;
    const center_z = group_drift * 0.2;
    const center_y = gerstner_height(center_x, center_z, t, this.waves) + 0.5;

    const target_x = center_x + (index === 0 ? 1.0 : -1.0);
    const target_z = center_z;

    const pos_x =
      day_position[0] * (1.0 - meet_progress) + target_x * meet_progress;
    const pos_z =
      day_position[2] * (1.0 - meet_progress) + target_z * meet_progress;

    const local_y = gerstner_height(pos_x, pos_z, t, this.waves) + 0.5;
    const pos_y = local_y * (1.0 - meet_progress) + center_y * meet_progress;

    const bob_x = 0.2 * Math.sin(sunset_t * 0.7);
    const bob_z = 0.15 * Math.cos(sunset_t * 0.6);

    return Mat4.translation(pos_x, pos_y, pos_z)
      .times(Mat4.rotation(bob_x, 1, 0, 0))
      .times(Mat4.rotation(bob_z, 0, 0, 1));
  }

  render_animation(caller) {
    // Call the setup code that we left inside the base class:
    super.render_animation(caller);

    this.uniforms.camera_transform = Mat4.inverse(this.uniforms.camera_inverse);

    // grab current scene state
    const state = this.scene_state;

    const gl = caller.context;

    const t = (this.t = this.uniforms.animation_time / 1000);

    // --- DYNAMIC BACKGROUND COLOR ---
    const camera_pos = this.uniforms.camera_transform
      .times(vec4(0, 0, 0, 1))
      .to3();
    const wave_height_at_camera = gerstner_height(
      camera_pos[0],
      camera_pos[2],
      t,
      this.waves,
    );

    // Added a +0.2 buffer to account for the horizontal wave pull
    const is_underwater = camera_pos[1] < wave_height_at_camera + 0.2;

    if (is_underwater) {
      gl.clearColor(0.0, 0.45, 0.65, 1.0); // Deep aqua underwater fog
    } else {
      gl.clearColor(0.85, 0.65, 0.55, 1.0); // Sunset sky
    }

    this.uniforms.lights = [
      defs.Phong_Shader.light_source(
        vec4(10, 30, -60, 1),
        color(1, 0.85, 0.5, 1),
        200000,
      ),
      defs.Phong_Shader.light_source(
        vec4(-10, 10, 10, 1),
        color(0.4, 0.6, 1, 1),
        10000,
      ),
    ];

    // Draw Caustic Seabed
    const seabed_T = Mat4.translation(0, -5, 0).times(Mat4.scale(150, 1, 150));
    this.shapes.seabed.draw(
      caller,
      this.uniforms,
      seabed_T,
      this.materials.caustic_sand,
    );

    // Draw Ocean Surface (Double-sided and transparent)
    this.shapes.ocean.draw(caller, this.uniforms, Mat4.identity(), {
      shader: this.ocean_shader,
      ...this.get_ocean_material(t),
    });

    // Draw Kelp
    this.kelp_manager.draw(caller, this.uniforms, this.waves);

    const sun_transform = Mat4.translation(this.sun_pos[0], this.sun_pos[1], this.sun_pos[2]).times(Mat4.scale(5, 5, 5));
    this.shapes.ball.draw(caller, this.uniforms, sun_transform, this.materials.sun);
    const halo_transform = Mat4.translation(this.sun_pos[0], this.sun_pos[1], this.sun_pos[2]).times(Mat4.scale(7, 7, 7));
    this.shapes.ball.draw(caller, this.uniforms, halo_transform, this.materials.sun_halo);

    for (let i = 0; i < this.otters.length; i++) {
      // set up otters for all scene states
      //console.log("Rendering otter at location: " + vec3(i * 10, gerstner_height(0, 0, t, this.waves), i * 10));
      const otter = this.otters[i];
      // force otters to lay down
      // keep the rest of the theta the same as current otter theta

      if (state == scene_states.IDLE) {
        // otter.draw(caller, this.uniforms, this.materials.fur);
      }
      else if (state == scene_states.DAY) {
        let theta = otter.get_theta();
        const otter_transform = this.get_day_otter_position(i, t);
        theta[0] = otter_transform[0];
        theta[1] = otter_transform[1]; // set body height to wave height at otter position
        theta[2] = otter_transform[2];
        otter.set_theta(theta);
        // update otter state after a few seconds of day state starting
        if (
          t - this.state_start_time > 5 &&
          this.otter_state === otter_states.IDLE
        ) {
          this.otter_state = otter_states.GRAB_SHELL;
          this.otter_start_grab_shell = t;
        }

        // if otter is to grab shell, perform IK to move right paw to shell location (lerp for smooth motion)
        if (
          this.otter_state === otter_states.GRAB_SHELL &&
          this.target_shell_locations[i] !== null &&
          this.target_end_effectors[i] !== null
        ) {
          let end_effector_pos = otter._get_end_effector_position(
            this.target_end_effectors[i],
          );
          let target_pos = vec3(
            this.target_shell_locations[i][0],
            otter_transform[1] - 0.1, // offset to grab shell above center of mass
            this.target_shell_locations[i][2],
          );
          let distance_to_target = target_pos.minus(end_effector_pos).norm();
          // console.log("End effector position: ", end_effector_pos);
          // console.log("Distance to target: ", distance_to_target);

          if (distance_to_target > 0.2) {
            // TODO: make lerping more smooth
            let alpha = Math.min(
              1,
              ((t - this.otter_start_grab_shell) % 3) / 3,
            ); // 3 second lerp
            const new_position = end_effector_pos
              .times(1 - alpha)
              .plus(target_pos.times(alpha));
            otter.iterative_inverse_kinematics(
              new_position,
              this.target_end_effectors[i],
            );
            //otter.iterative_inverse_kinematics(this.target_shell_locations[i], this.target_end_effectors[i]);
          } else if (i == 1) {
            this.otter_state = otter_states.MOVE_SHELL_OVER_CHEST;
          }
        } else if (this.otter_state === otter_states.MOVE_SHELL_OVER_CHEST) {
          // once close enough to the shell, rotate both arms so that otter holds shell above its chest
          // move shell with otter by setting target shell location to at end effector position every frame
          let theta = otter.get_theta();
          // target theta values
          let target_shoulder_theta = [0, -2, 0, 0, 2, 0];
          // lerp theta values
          for (let i = 0; i < target_shoulder_theta.length; i++) {
            theta[6 + i] = theta[6 + i] * 0.9 + target_shoulder_theta[i] * 0.1;
          }
          otter.set_theta(theta);
          // keep shell on end effector
          this.target_shell_locations[i] = otter._get_end_effector_position(
            this.target_end_effectors[i],
          );
          this.shell_positions[i] = this.target_shell_locations[i];
          let should_transition = true;
          // if reached target theta values, transition to next state
          for (let i = 0; i < target_shoulder_theta.length; i++) {
            if (Math.abs(theta[6 + i] - target_shoulder_theta[i]) > 0.1) {
              should_transition = false;
            }
          }
          if (should_transition && i == 1) {
            this.otter_state = otter_states.BREAK_SHELL;
            this.otter_start_break_shell = t;
          }
        } else if (this.otter_state === otter_states.BREAK_SHELL) {
          // once shell is above chest, spawn shell shard and transition to idle state
          // console.log("Breaking shell for otter " + i);

          // rotate shoulders about x axis from 0 to PI/2 back to 0 using triangle wave (sinusoidal for smoothness)
          let theta = otter.get_theta();
          const elapsed = t - this.otter_start_break_shell;
          const cycle_period = 0.5;
          const normalized_t = (elapsed % cycle_period) / cycle_period;
          const triangle =
            normalized_t < 0.5 ? normalized_t * 2 : (1 - normalized_t) * 2;
          const shoulder_rotation = (Math.PI / 5) * triangle;
          let target_shoulder_theta = [
            shoulder_rotation,
            -2,
            0,
            shoulder_rotation,
            2,
            0,
          ];
          for (let i = 0; i < target_shoulder_theta.length; i++) {
            theta[6 + i] = target_shoulder_theta[i];
          }
          otter.set_theta(theta);

          if (t - this.otter_start_break_shell > 4.5 * cycle_period) {
            if (i == 1) {
              this.otter_state = otter_states.SHELL_SHATTERS;
              this.otter_start_shatter_shell = t;
            }
            for (let j = 0; j < 15; j++) {
              this.particles.push(
                new Shell_Particle(this.shell_positions[i], color(1, 1, 1, 1)),
              );
            }
            this.draw_shells[i] = false;
          }

          // keep shell on end effector
          this.target_shell_locations[i] = otter._get_end_effector_position(
            this.target_end_effectors[i],
          );
          this.shell_positions[i] = this.target_shell_locations[i];
        } else if (this.otter_state === otter_states.SHELL_SHATTERS) {
          // spawn shell shard at shell location with random velocity, then transition to idle state
          const dt = this.dt ? t - this.last_t : 1 / 60; // 60 fps as used before
          this.last_t = t;
          this.dt = dt;
          for (let p of this.particles) {
            p.update(dt);
            // stop particles from falling through the floor - maybe disregard once we integrate this into ocean scene
            // if (p.position[1] < this.GROUND_Y + p.scale) {
            //     p.position[1] = this.GROUND_Y + p.scale;
            //     p.velocity[1] *= -0.5; // bounce
            //     p.velocity[0] *= 0.8; // friction
            //     p.velocity[2] *= 0.8;
            // }
            let p_transform = Mat4.translation(
              p.position[0],
              p.position[1],
              p.position[2],
            )
              .times(
                Mat4.rotation(
                  p.rot_angle,
                  p.rot_axis[0],
                  p.rot_axis[1],
                  p.rot_axis[2],
                ),
              )
              .times(Mat4.scale(p.scale, p.scale, p.scale));
            let p_color = color(
              p.color[0],
              p.color[1],
              p.color[2],
              Math.max(0, p.life),
            ); // fade out alpha based on particle life
            this.shapes.shard.draw(caller, this.uniforms, p_transform, {
              ...this.materials.plastic,
              color: p_color,
            }); // use custom shard class to render particles
          }
          if(t - this.otter_start_shatter_shell > 0.2) {
            if (i == 1) {
              this.otter_state = otter_states.EAT_OYSTER;
              this.otter_start_eat_oyster = t;
            }
          }
        }
        else if (this.otter_state === otter_states.EAT_OYSTER) {
          // rotate otter head back and forth to simulate eating
          let theta = otter.get_theta();
          // bring arms to mouth
          const target_shoulder_theta = [-Math.PI / 6, -2, 0, -Math.PI / 6, 2, 0];
          for(let j = 0; j < target_shoulder_theta.length; j++) {
            theta[6 + j] = theta[6 + j] * 0.9 + target_shoulder_theta[j] * 0.1;
          }

          // draw oyster meat as a small sphere at end effector position
          let target_oyster_pos = otter._get_end_effector_position(this.target_end_effectors[i]);
          const oyster_transform = Mat4.translation(
            target_oyster_pos[0],
            target_oyster_pos[1],
            target_oyster_pos[2],
          ).times(Mat4.scale(0.1, 0.1, 0.4));
          this.shapes.ball.draw(caller, this.uniforms, oyster_transform, {
            ...this.materials.plastic,
            color: color(1, 0.9, 0.8, 1),
          });

          const head_rotation = (Math.PI / 12) * Math.sin((t - this.otter_start_eat_oyster) * 10);
          theta[23] = head_rotation; // rotate head about x axis
          otter.set_theta(theta);

          // after a few seconds of eating, switch to sunset scene
          if (t - this.otter_start_eat_oyster > 4) {
            this.setup_sunset();
          }
        }

        // DRAW OBJECTS IN SCENE
        // otter
        otter.draw(caller, this.uniforms, this.materials.fur);
        // rock
        const otter_rotation = vec3(-Math.PI / 2, 0, 0);
        const rock_transform = Mat4.translation(
          otter_transform[0],
          otter_transform[1],
          otter_transform[2],
        )
          .times(Mat4.rotation(otter_rotation[0], 1, 0, 0))
          .times(Mat4.rotation(otter_rotation[1], 0, 1, 0))
          .times(Mat4.rotation(otter_rotation[2], 0, 0, 1))
          .times(Mat4.translation(0, 1, 0.5))
          .times(Mat4.scale(0.25, 0.25, 0.25));
        this.shapes.rock.draw(caller, this.uniforms, rock_transform, {
          ...this.materials.plastic,
          color: color(0.5, 0.5, 0.5, 1),
        });

        // shell
        if (!this.draw_shells[i]) {
          continue;
        }
        let shell_location = this.shell_positions[i];
        const shell_transform = Mat4.translation(
          shell_location[0],
          this.otter_state === otter_states.IDLE ||
            this.otter_state === otter_states.GRAB_SHELL
            ? otter_transform[1]
            : shell_location[1],
          shell_location[2],
        )
          .times(Mat4.scale(0.25, 0.25, 0.25))
          .times(Mat4.rotation(-Math.PI / 2, 1, 0, 0));
        this.shapes.shell.draw(caller, this.uniforms, shell_transform, {
          ...this.materials.plastic,
          color: color(0.8, 0.8, 0.9, 1),
        });
      }
      else if (state == scene_states.SUNSET) {
        const sunset_t = t - this.state_start_time;

        const otter_T = this.get_sunset_drift_transform(i, t, sunset_t);
        otter.draw(caller, this.uniforms, this.materials.fur, otter_T);

        // if sunset_t is less than 5 seconds, lerp camera from DAY state, else lerp camera to NIGHT

        if (sunset_t < 5) {
          // LERP from DAY camera to SUNSET camera
          const day_eye = vec3(-2.5, this.GROUND_Y + 4, -12);
          const day_at = vec3(-2.5, this.GROUND_Y + 1, 0);

          const sunset_eye = vec3(-2.5, this.GROUND_Y + 12, 12);
          const sunset_at = vec3(-2.5, this.GROUND_Y + 1, 0);

          const cam_alpha = this.ease(sunset_t / 5);
          const eye = vec3(
            day_eye[0] * (1 - cam_alpha) + sunset_eye[0] * cam_alpha,
            day_eye[1] * (1 - cam_alpha) + sunset_eye[1] * cam_alpha,
            day_eye[2] * (1 - cam_alpha) + sunset_eye[2] * cam_alpha,
          );
          const at = vec3(
            day_at[0] * (1 - cam_alpha) + sunset_at[0] * cam_alpha,
            day_at[1] * (1 - cam_alpha) + sunset_at[1] * cam_alpha,
            day_at[2] * (1 - cam_alpha) + sunset_at[2] * cam_alpha,
          );
          const up = vec3(0, 1, 0);
          const cam = Mat4.look_at(eye, at, up);
          this.uniforms.camera_inverse = cam;

          // lerp otter head angle so that it is slightly titled towards body

          // lerp otter arm angles from holding shell to relaxed at sides
          let theta = otter.get_theta();
          let target_shoulder_theta = [0, 0, 0, 0, 0, 0];
          theta[23] = theta[23] * (1 - cam_alpha) + (Math.PI / 12) * cam_alpha; // head rotation
          for (let j = 0; j < target_shoulder_theta.length; j++) {
            theta[6 + j] =
              theta[6 + j] * (1 - cam_alpha) + target_shoulder_theta[j] * cam_alpha;
          }
          otter.set_theta(theta);

        } else {
          // camera transitions over the same 10-second sunset window as blend
          const blend = this.ease(Math.min(Math.max((sunset_t - 5) / 10, 0.0), 1.0)); // 10 sec transition

          const cam_alpha = blend; // use same alpha for camera transition for smoothness

          // camera start and end values
          const start_eye = vec3(-2.5, this.GROUND_Y + 12, 12);
          const start_at = vec3(-2.5, this.GROUND_Y + 1, 0);

          const target_eye = vec3(-2.5, this.GROUND_Y + 10, 35);
          const target_at = vec3(-2.5, this.GROUND_Y + 10, 0);
          // LERP
          const eye = vec3(
            start_eye[0] + (target_eye[0] - start_eye[0]) * cam_alpha,
            start_eye[1] + (target_eye[1] - start_eye[1]) * cam_alpha,
            start_eye[2] + (target_eye[2] - start_eye[2]) * cam_alpha,
          );
          const at = vec3(
            start_at[0] + (target_at[0] - start_at[0]) * cam_alpha,
            start_at[1] + (target_at[1] - start_at[1]) * cam_alpha,
            start_at[2] + (target_at[2] - start_at[2]) * cam_alpha,
          );
          const up = vec3(0, 1, 0);
          const cam = Mat4.look_at(eye, at, up);
          this.uniforms.camera_inverse = cam;

          // SUNSET TO NIGHT SKY TRANSITION
          const sky_transform = Mat4.translation(0, this.GROUND_Y, 0).times(
            Mat4.scale(-this.SKY_RADIUS, this.SKY_RADIUS, this.SKY_RADIUS),
          );
          gl.depthMask(false); // don't write to depth buffer so that sky doesn't occlude

          this.shapes.ball.draw(caller, this.uniforms, sky_transform, {
            ...this.materials.night,
            color: color(0, 0, 0, blend),
          });

          this.shapes.ball.draw(caller, this.uniforms, sky_transform, {
            ...this.materials.sunset,
            color: color(0, 0, 0, 1 - blend),
          });

          gl.depthMask(true); // re-enable for everything else

          // if (i === 0) {
          //   this.spline_curve.draw(caller, this.uniforms);
          // }

          if (sunset_t > 15 && i === 1 && this.scene_state === scene_states.SUNSET) {
            this.setup_night();
          }
        }
      } else if (state == scene_states.NIGHT) {
        const night_t = t - this.state_start_time;
    
        if (i === 0) {
            const sky_transform = Mat4.translation(0, this.GROUND_Y, 0).times(
                Mat4.scale(-this.SKY_RADIUS, this.SKY_RADIUS, this.SKY_RADIUS)
            );
            gl.depthMask(false);
            this.shapes.ball.draw(caller, this.uniforms, sky_transform, this.materials.night);
            gl.depthMask(true);
        }
    
        const speed = 0.05;
        const spline_t = Math.max(1.0 - night_t * speed, 0.0001);
    
        const spline_pos = this.spline.get_position(spline_t);
        const spline_tan = this.spline.get_tangent(spline_t);
    
        let target_forward = vec3(spline_tan[0], 0, spline_tan[2]);
        if (target_forward.norm() > 0.001) target_forward = target_forward.normalized();
        else target_forward = vec3(0, 0, -1);
    
        const blend_duration = 3.0;
        const blend_factor = Math.min(night_t / blend_duration, 1.0);
    
        const forward   = vec3(0,0,-1).times(1 - blend_factor).plus(target_forward.times(blend_factor)).normalized();
        const right_vec = forward.cross(vec3(0, 1, 0)).normalized();
    
        const hold_dist = 0.85;
        const side_dir  = i === 0 ? 1 : 1;
    
        const T0 = this.night_start_transforms[i];
        const sunset_end_pos = vec3(T0[0][3], T0[1][3], T0[2][3]);
    
        const spline_target_pos = spline_pos.plus(right_vec.times(hold_dist * side_dir));
        let pos = sunset_end_pos.times(1 - blend_factor).plus(spline_target_pos.times(blend_factor));
        pos[1] = gerstner_height(spline_pos[0], spline_pos[2], t, this.waves) + 0.5;
    
        let theta = new Array(26).fill(0);
        theta[0] = pos[0];
        theta[1] = pos[1];
        theta[2] = pos[2];
        theta[3] = -Math.PI / 2 + this.night_start_bob_x * (1 - blend_factor);
    
        const target_yaw = Math.atan2(forward[0], forward[2]) - Math.PI;
        let yaw_diff = target_yaw - this.night_start_bob_z;
        while (yaw_diff >  Math.PI) yaw_diff -= 2 * Math.PI;
        while (yaw_diff < -Math.PI) yaw_diff += 2 * Math.PI;
        theta[5] = this.night_start_bob_z + yaw_diff * blend_factor;
    
        if (i === 0) {
            theta[7] = (-Math.PI / 6 + (Math.PI / 6) * Math.sin(t)) * blend_factor;
        } else {
            theta[10] = (Math.PI / 6 + (Math.PI / 6) * Math.sin(t + Math.PI)) * blend_factor;
        }
    
        // Tail / leg sway
        theta[12] = (Math.PI / 36) * Math.sin(t)            * blend_factor;
        theta[15] = (Math.PI / 36) * Math.sin(t + Math.PI)  * blend_factor;
        theta[18] = (Math.PI / 6)  * Math.sin(t)            * blend_factor;
        theta[19] = (Math.PI / 6)  * Math.sin(t + Math.PI)  * blend_factor;
        theta[21] = (Math.PI / 6)  * Math.sin(t)            * blend_factor;
        theta[24] = (Math.PI / 6)  * Math.sin(t)            * blend_factor;
        theta[23] = 0.1            * Math.sin(t + Math.PI)  * blend_factor;
    
        otter.set_theta(theta);
    
        // IK the reaching arm to the shared spline midpoint
        const inward_dir = right_vec.times(-side_dir);
        const safe_reach_target = vec3(
            pos[0] + inward_dir[0] * 0.7,
            pos[1] - 0.05,
            pos[2] + inward_dir[2] * 0.7
        );
        const reaching_arm = (i === 0) ? LEFT_ARM : RIGHT_ARM;
        if (blend_factor > 0.01) {
            const ee = otter._get_end_effector_position(reaching_arm);
            if (ee.minus(safe_reach_target).norm() < 1.2) {
                otter.iterative_inverse_kinematics(safe_reach_target, reaching_arm);
            }
        }
    
        otter.draw(caller, this.uniforms, this.materials.fur);
      }
    }
  }

  render_controls() {
    // render_controls(): Sets up a panel of interactive HTML elements, including
    // buttons with key bindings for affecting this scene, and live info readouts.
    this.control_panel.innerHTML += "Main Scene:";
    this.key_triggered_button("Start animation", [], this.setup_day);
  }

  setup_day() {
    this.scene_state = scene_states.DAY;
    this.state_start_time = this.uniforms.animation_time / 1000;

    // shell for otter 0
    this.shell_positions.push(vec3(1, -1, -1.15));
    this.draw_shells.push(true);

    // shell for otter 1
    this.shell_positions.push(vec3(-6, -1.25, -1.15));
    this.draw_shells.push(true);
    this.otter_state = otter_states.IDLE;
    // ensure otter model is initialized with current theta before querying end effectors
    for (let i = 0; i < this.otters.length; i++) {
      this.target_shell_locations[i] = this.shell_positions[i];
      // check which end effector is closer to shell and set target end effector index accordingly
      const right_arm_position =
        this.otters[i]._get_end_effector_position(RIGHT_ARM);
      const left_arm_position =
        this.otters[i]._get_end_effector_position(LEFT_ARM);
      const distance_to_right_arm = right_arm_position
        .minus(this.target_shell_locations[i])
        .norm();
      const distance_to_left_arm = left_arm_position
        .minus(this.target_shell_locations[i])
        .norm();
      if (distance_to_right_arm < distance_to_left_arm) {
        this.target_end_effectors[i] = RIGHT_ARM;
      } else {
        this.target_end_effectors[i] = LEFT_ARM;
      }
      // rotate to be lying down
      let theta = this.otters[i].get_theta();
      const otter_rotation = vec3(-Math.PI / 2, 0, 0);
      theta[3] = otter_rotation[0];
      theta[4] = otter_rotation[1];
      theta[5] = otter_rotation[2];
      //theta[23] = Math.PI / 6;
      this.otters[i].set_theta(theta);
    }
  }

  setup_sunset() {
    this.scene_state = scene_states.SUNSET;
    this.state_start_time = this.uniforms.animation_time / 1000;

    for (let i = 0; i < this.otters.length; i++) {
        let theta = this.otters[i].get_theta();
        for (let j = 0; j < theta.length; j++) {
            if ((j < 6 || j >= 12) && (j < 23 || j > 23)) theta[j] = 0;
        }
        theta[3] = -Math.PI / 2;
        this.otters[i].set_theta(theta);
    }

    // Anchor camera to exactly where the sunset lerp expects to start from
    this.uniforms.camera_inverse = Mat4.look_at(
        vec3(-2.5, this.GROUND_Y + 4, -12),
        vec3(-2.5, this.GROUND_Y + 1, 0),
        vec3(0, 1, 0)
    );

  }

  setup_night() {
    // Capture sunset_t BEFORE overwriting state_start_time
    const sunset_t_end = this.uniforms.animation_time / 1000 - this.state_start_time;

    this.scene_state = scene_states.NIGHT;
    this.state_start_time = this.uniforms.animation_time / 1000;

    this.night_start_bob_x = 0.2 * Math.sin(sunset_t_end * 0.7);
    this.night_start_bob_z = 0.15 * Math.cos(sunset_t_end * 0.6);

    const t = this.uniforms.animation_time / 1000;
    this.night_start_transforms = [0, 1].map(i =>
        this.get_sunset_drift_transform(i, t, sunset_t_end)
    );

    const target_eye = vec3(-2.5, this.GROUND_Y + 10, 35);
    const target_at  = vec3(-2.5, this.GROUND_Y + 10, 0);
    this.uniforms.camera_inverse = Mat4.look_at(target_eye, target_at, vec3(0, 1, 0));
  }
}
