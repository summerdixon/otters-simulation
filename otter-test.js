import { tiny, defs } from "./examples/common.js";
import {
  Curve_shape,
  infinity_spline,
  wave_spline,
  drift_spline,
} from "./spline.js";

import { LEFT_ARM, RIGHT_ARM, Otter_Model } from "./otter-model.js";

const otter_states = {
  IDLE: 0,
  GRAB_SHELL: 1,
  MOVE_SHELL_OVER_CHEST: 2,
  BREAK_SHELL: 3,
  SHELL_SHATTERS: 4,
};

// Pull these names into this module's scope for convenience:
const { vec3, vec4, color, Mat4, Shape, Material, Shader, Texture, Component } =
  tiny;

/* SHELL LOGIC */

class Shell_Particle {
    constructor(start_pos, color) {
        this.position = start_pos.copy();
        
        const theta = Math.random() * 2 * Math.PI; // horizontal angle
        const phi = Math.acos((Math.random() * 2) - 1); // vertical angle
        const speed = 2.0 + Math.random() * 4.0; // explosion force
        
                                    // x-component                            y-component                  z-component
        this.velocity = vec3(speed*Math.sin(phi)*Math.cos(theta), speed*Math.sin(phi)*Math.sin(theta), speed*Math.cos(phi));
        
        // random rotation axis and spin speed
        this.rot_axis = vec3(Math.random(), Math.random(), Math.random()).normalized();
        this.rot_angle = 0;
        this.rot_speed = (Math.random() - 0.5) * 10.0;
    
        this.color = color;
        this.life = 0.75;
        this.scale = 0.15 + Math.random() * 0.3;
    }

    update(dt) {
        const gravity = vec3(0, -9.8, 0);
        this.velocity = this.velocity.plus(gravity.times(dt));
        this.position = this.position.plus(this.velocity.times(dt));
        this.rot_angle += this.rot_speed * dt;
        this.life -= dt * 0.5; 
    }
}

class Shell_Shard extends Shape {
    constructor() {
        super("position", "normal", "texture_coord");
        
        // let the shards be random sizes in the general shape of a tetrahedron
        const p0 = vec3(0, Math.random(), 0); // top
        const p1 = vec3(-Math.random(), -Math.random(), Math.random()); // bottom front-left
        const p2 = vec3(Math.random(), -Math.random(), Math.random()); // bottom front-right
        const p3 = vec3(0, -Math.random(), -Math.random()); // bottom back

        // helper function to build a face with flat normals
        const add_face = (a, b, c) => {
            this.arrays.position.push(a, b, c);
            const normal = b.minus(a).cross(c.minus(a)).normalized();
            this.arrays.normal.push(normal, normal, normal);
            this.arrays.texture_coord.push([0,0], [1,0], [0,1]); 
        };

        add_face(p0, p1, p2); // front
        add_face(p0, p2, p3); // right
        add_face(p0, p3, p1); // left
        add_face(p3, p2, p1); // bottom

        this.indices.push(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11);
    }
}

export const Otter_base = (defs.Otter_base = class Otter_base extends (
  Component
) {
  // **Otter_base** is a Scene that can be added to any display canvas.
  // This particular scene is broken up into two pieces for easier understanding.
  // The piece here is the base class, which sets up the machinery to draw a simple
  // scene demonstrating a few concepts.  A subclass of it, Assign_one_hermite,
  // exposes only the display() method, which actually places and draws the shapes,
  // isolating that code so it can be experimented with on its own.
  init() {
    console.log("init");

    // constructor(): Scenes begin by populating initial values like the Shapes and Materials they'll need.
    this.hover = this.swarm = false;
    // At the beginning of our program, load one of each of these shape
    // definitions onto the GPU.  NOTE:  Only do this ONCE per shape it
    // would be redundant to tell it again.  You should just re-use the
    // one called "box" more than once in display() to draw multiple cubes.
    // Don't define more than one blueprint for the same thing here.
    this.shapes = {
      box: new defs.Cube(),
      ball: new defs.Subdivision_Sphere(4),
      axis: new defs.Axis_Arrows(),
      rock: new defs.Shape_From_File("assets/rock.obj"),
      shell: new defs.Shape_From_File("assets/shell.obj"),
      shard: new Shell_Shard(),
    };

    // *** Materials: ***  A "material" used on individual shapes specifies all fields
    // that a Shader queries to light/color it properly.  Here we use a Phong shader.
    // We can now tweak the scalar coefficients from the Phong lighting formulas.
    // Expected values can be found listed in Phong_Shader::update_GPU().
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

    this.materials.fur = {
      shader: phong,
      ambient: 0.08,
      diffusivity: 0.9,
      specularity: 1.0,
      smoothness: 20,
      color: color(0.6, 0.4, 0.2, 1.0),
    };

    this.ball_location = vec3(1, 1, 1);
    this.ball_radius = 0.25;
    this.draw_spline = false;
    this.spline = null;
    this.curve = null;

    this.otter_state = otter_states.IDLE;
    this.otter_start_grab_shell = 0;
    this.otter_start_break_shell = 0;
    this.target_shell_location = null;
    this.target_end_effector = null;

    this.shell_positions = [];
    this.particles = [];
    this.draw_shells = [];

    this.draw_otter = false;

    this.otter = new Otter_Model();
  }

  render_animation(caller) {
    // display():  Called once per frame of animation.  We'll isolate out
    // the code that actually draws things into Assign_one_hermite, a
    // subclass of this Scene.  Here, the base class's display only does
    // some initial setup.

    // Setup -- This part sets up the scene's overall camera matrix, projection matrix, and lights:
    if (!caller.controls) {
      this.animated_children.push(
        (caller.controls = new defs.Movement_Controls({
          uniforms: this.uniforms,
        })),
      );
      caller.controls.add_mouse_controls(caller.canvas);

      // Define the global camera and projection matrices, which are stored in shared_uniforms.  The camera
      // matrix follows the usual format for transforms, but with opposite values (cameras exist as
      // inverted matrices).  The projection matrix follows an unusual format and determines how depth is
      // treated when projecting 3D points onto a plane.  The Mat4 functions perspective() or
      // orthographic() automatically generate valid matrices for one.  The input arguments of
      // perspective() are field of view, aspect ratio, and distances to the near plane and far plane.

      // !!! Camera changed here
      Shader.assign_camera(
        Mat4.look_at(vec3(10, 10, 10), vec3(0, 0, 0), vec3(0, 1, 0)),
        this.uniforms,
      );
    }
    this.uniforms.projection_transform = Mat4.perspective(
      Math.PI / 4,
      caller.width / caller.height,
      1,
      100,
    );

    // *** Lights: *** Values of vector or point lights.  They'll be consulted by
    // the shader when coloring shapes.  See Light's class definition for inputs.
    const t = (this.t = this.uniforms.animation_time / 1000);
    const angle = Math.sin(t);

    // const light_position = Mat4.rotation( angle,   1,0,0 ).times( vec4( 0,-1,1,0 ) ); !!!
    // !!! Light changed here
    const light_position = vec4(
      20 * Math.cos(angle),
      20,
      20 * Math.sin(angle),
      1.0,
    );
    this.uniforms.lights = [
      defs.Phong_Shader.light_source(
        light_position,
        color(1, 1, 1, 1),
        1000000,
      ),
    ];

    // draw axis arrows.
    this.shapes.axis.draw(
      caller,
      this.uniforms,
      Mat4.identity(),
      this.materials.rgb,
    );
  }
});

export class Otter_Test extends Otter_base {
  // **Assign_one_hermite** is a Scene object that can be added to any display canvas.
  // This particular scene is broken up into two pieces for easier understanding.
  // See the other piece, My_Demo_Base, if you need to see the setup code.
  // The piece here exposes only the display() method, which actually places and draws
  // the shapes.  We isolate that code so it can be experimented with on its own.
  // This gives you a very small code sandbox for editing a simple scene, and for
  // experimenting with matrix transformations.
  render_animation(caller) {
    // display():  Called once per frame of animation.  For each shape that you want to
    // appear onscreen, place a .draw() call for it inside.  Each time, pass in a
    // different matrix value to control where the shape appears.

    // Variables that are in scope for you to use:
    // this.shapes.box:   A vertex array object defining a 2x2x2 cube.
    // this.shapes.ball:  A vertex array object defining a 2x2x2 spherical surface.
    // this.materials.metal:    Selects a shader and draws with a shiny surface.
    // this.materials.plastic:  Selects a shader and draws a more matte surface.
    // this.lights:  A pre-made collection of Light objects.
    // this.hover:  A boolean variable that changes when the user presses a button.
    // shared_uniforms:  Information the shader needs for drawing.  Pass to draw().
    // caller:  Wraps the WebGL rendering context shown onscreen.  Pass to draw().

    // Call the setup code that we left inside the base class:
    super.render_animation(caller);

    /**********************************
     Start coding down here!!!!
     **********************************/
    // From here on down it's just some example shapes drawn for you -- freely
    // replace them with your own!  Notice the usage of the Mat4 functions
    // translation(), scale(), and rotation() to generate matrices, and the
    // function times(), which generates products of matrices.

    const blue = color(0, 0, 1, 1),
      yellow = color(1, 0.7, 0, 1);

    const t = (this.t = this.uniforms.animation_time / 1000);

    const dt = this.uniforms.animation_delta_time / 1000;

    // !!! Draw ground
    let floor_transform = Mat4.translation(0, 0, 0).times(
      Mat4.scale(10, 0.01, 10),
    );
    this.shapes.box.draw(caller, this.uniforms, floor_transform, {
      ...this.materials.plastic,
      color: color(0.3, 0.3, 0.8, 1),
    });

    // otter transform with spline
    if (this.draw_spline && this.curve) {
      this.curve.draw(
        caller,
        this.uniforms,
        Mat4.identity(),
        this.materials.plastic,
      );

      // draw a ball moving along the spline
      const speed = 0.5;
      const spline_t = 0.5 * (1 + Math.sin(t * speed));
      const ball_transform = Mat4.translation(
        this.spline.get_position(spline_t)[0],
        this.spline.get_position(spline_t)[1],
        this.spline.get_position(spline_t)[2],
      ).times(Mat4.scale(this.ball_radius, this.ball_radius, this.ball_radius));

      // this.shapes.ball.draw(caller, this.uniforms, ball_transform, {
      //   ...this.materials.metal,
      //   color: blue,
      // });
      if(this.draw_otter) {
        // draw otter
        this.otter.draw(caller, this.uniforms, this.materials.fur);
        let theta = new Array(26).fill(0);
        // make otter follow spline
        let otter_transform = vec3(this.spline.get_position(spline_t)[0], this.spline.get_position(spline_t)[1], this.spline.get_position(spline_t)[2]);
        theta[0] = otter_transform[0]; // Tx
        theta[1] = otter_transform[1]; // Ty
        theta[2] = otter_transform[2]; // Tz
        // to make motion seem more smooth, rotate otter in direction of movement
        // Rx
        let otter_rotation = vec3(
          -Math.PI / 2,
          0,
          Math.atan2(
            this.spline.get_tangent(spline_t)[1],
            Math.sqrt(
              this.spline.get_tangent(spline_t)[0] ** 2 +
                this.spline.get_tangent(spline_t)[2] ** 2,
            )
          )
        );
        theta[3] = otter_rotation[0];
        // Rz
        theta[5] = otter_rotation[2];
        theta[7] = -Math.PI / 6 + (Math.PI / 6) * Math.sin(t);
        theta[10] = Math.PI / 6 + (Math.PI / 6) * Math.sin(t + Math.PI);
        theta[12] = (Math.PI / 36) * Math.sin(t);
        theta[15] = (Math.PI / 36) * Math.sin(t + Math.PI);
        theta[18] = (Math.PI / 6) * Math.sin(t);
        theta[19] = (Math.PI / 6) * Math.sin(t + Math.PI);
        theta[21] = (Math.PI / 6) * Math.sin(t);
        theta[24] = (Math.PI / 6) * Math.sin(t);
        theta[23] = (0.1) * Math.sin(t + Math.PI);
        this.otter.set_theta(theta);

        // draw rock on otter's chest
        let rock_transform = Mat4.translation(
          otter_transform[0],
          otter_transform[1],
          otter_transform[2],
        ).times(Mat4.rotation(otter_rotation[0], 1, 0, 0))
        .times(Mat4.rotation(otter_rotation[1], 0, 1, 0))
        .times(Mat4.rotation(otter_rotation[2], 0, 0, 1))
        .times(Mat4.translation(0, 1, 0.5))
        .times(Mat4.scale(0.25, 0.25, 0.25));
        this.shapes.rock.draw(caller, this.uniforms, rock_transform, {
          ...this.materials.plastic,
          color: color(0.5, 0.5, 0.5, 1),
        });
      }
    }
    // otter without spline
    else if (this.draw_otter) {
      // force otter to lay down
      // keep the rest of the theta the same as current otter theta
      let theta = this.otter.get_theta();
      const otter_transform = vec3(0, 1 + 0.1 * Math.sin(t), 0);
      const otter_rotation = vec3(-Math.PI / 2, 0, 0);
      theta[1] = otter_transform[1];
      theta[3] = otter_rotation[0];
      this.otter.set_theta(theta);
      
      // if otter is to grab shell, perform IK to move right paw to shell location (lerp for smooth motion)
      if(this.otter_state === otter_states.GRAB_SHELL && this.target_end_effector !== null) {
        let end_effector_pos = this.otter._get_end_effector_position(this.target_end_effector);
        let distance_to_target = this.target_shell_location.minus(end_effector_pos).norm();
        // console.log("End effector position: ", end_effector_pos);
        // console.log("Distance to target: ", distance_to_target);
        
        if (distance_to_target > 0.25) {
          // TODO: make lerping more smooth
          let alpha = Math.min(1, (t - this.otter_start_grab_shell) % 3 / 3); // 3 second lerp
          const new_position = end_effector_pos.times(1 - alpha).plus(this.target_shell_location.times(alpha));
          this.otter.iterative_inverse_kinematics(new_position, this.target_end_effector);
          //this.otter.iterative_inverse_kinematics(this.target_shell_location, this.target_end_effector);
        }
        else{
          this.otter_state = otter_states.MOVE_SHELL_OVER_CHEST;
        }
      }
      else if(this.otter_state === otter_states.MOVE_SHELL_OVER_CHEST) {
          // once close enough to the shell, rotate both arms so that otter holds shell above its chest
          // move shell with otter by setting target shell location to at end effector position every frame
          let theta = this.otter.get_theta();
          // target theta values
          let target_shoulder_theta = [0, -2, 0, 0, 2, 0];
          // lerp theta values
          for(let i = 0; i < target_shoulder_theta.length; i++) {
            theta[6 + i] = theta[6 + i] * 0.9 + target_shoulder_theta[i] * 0.1;
          }
          this.otter.set_theta(theta);
          // keep shell on end effector
          this.target_shell_location = this.otter._get_end_effector_position(this.target_end_effector);
          this.shell_positions[0] = this.target_shell_location;

          let should_transition = true;
          // if reached target theta values, transition to next state
          for(let i = 0; i < target_shoulder_theta.length; i++) {
            if(Math.abs(theta[6 + i] - target_shoulder_theta[i]) > 0.1) {
              should_transition = false;
            }
          }
          if(should_transition) {
            this.otter_state = otter_states.BREAK_SHELL;
            this.otter_start_break_shell = t;
          }
      }
      else if(this.otter_state === otter_states.BREAK_SHELL) {
          // once shell is above chest, spawn shell shard and transition to idle state
          console.log("Breaking shell");


          // rotate shoulders about x axis from 0 to PI/2 back to 0 using triangle wave (sinusoidal for smoothness)
          let theta = this.otter.get_theta();
          const elapsed = t - this.otter_start_break_shell;
          const cycle_period = 0.5;
          const normalized_t = (elapsed % cycle_period) / cycle_period;
          const triangle = normalized_t < 0.5 ? normalized_t * 2 : (1 - normalized_t) * 2;
          const shoulder_rotation = (Math.PI / 5) * triangle;
          let target_shoulder_theta = [shoulder_rotation, -2, 0, shoulder_rotation, 2, 0];
          for(let i = 0; i < target_shoulder_theta.length; i++) {
            theta[6 + i] = target_shoulder_theta[i];
          }
          this.otter.set_theta(theta);

          if(t - this.otter_start_break_shell > 5.5 * cycle_period) {
            this.otter_state = otter_states.SHELL_SHATTERS;
            console.log("Shell shatters");
            for (let i = 0; i < 15; i++){
              this.particles.push(new Shell_Particle(this.shell_positions[0], color(1, 1, 1, 1)));
            }
            this.draw_shells[0] = false;
          }

          // keep shell on end effector
          this.target_shell_location = this.otter._get_end_effector_position(this.target_end_effector);
          this.shell_positions[0] = this.target_shell_location;
      }
      else if(this.otter_state === otter_states.SHELL_SHATTERS) {
          // spawn shell shard at shell location with random velocity, then transition to idle state
          const dt = this.dt ? (t - this.last_t) : 1/60; // 60 fps as used before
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
            let p_transform = Mat4.translation(p.position[0], p.position[1], p.position[2]).times(Mat4.rotation(p.rot_angle, p.rot_axis[0], p.rot_axis[1], p.rot_axis[2])).times(Mat4.scale(p.scale, p.scale, p.scale));
            let p_color = color(p.color[0], p.color[1], p.color[2], Math.max(0, p.life)); // fade out alpha based on particle life
            this.shapes.shard.draw(caller, this.uniforms, p_transform, { ...this.materials.plastic, color: p_color }); // use custom shard class to render particles
        }
      }

      this.otter.draw(caller, this.uniforms, this.materials.fur);

      const rock_transform = Mat4.translation(otter_transform[0], otter_transform[1], otter_transform[2])
        .times(Mat4.rotation(otter_rotation[0], 1, 0, 0))
        .times(Mat4.rotation(otter_rotation[1], 0, 1, 0))
        .times(Mat4.rotation(otter_rotation[2], 0, 0, 1))
        .times(Mat4.translation(0, 1, 0.5))
        .times(Mat4.scale(0.25, 0.25, 0.25));
      this.shapes.rock.draw(caller, this.uniforms, rock_transform, {
        ...this.materials.plastic,
        color: color(0.5, 0.5, 0.5, 1),
      });
    }

    for (let i = 0; i < this.shell_positions.length; i++) {
      if (!this.draw_shells[i]) {
        continue;
      }
      let shell_location = this.shell_positions[i];
      const shell_transform = Mat4.translation(
        shell_location[0],
        shell_location[1],
        shell_location[2],
      ).times(Mat4.scale(0.25, 0.25, 0.25))
      .times(Mat4.rotation(-Math.PI / 2, 1, 0, 0));
      this.shapes.shell.draw(caller, this.uniforms, shell_transform, {
        ...this.materials.plastic,
        color: color(0.8, 0.8, 0.9, 1),
      });
    }
  }

  render_controls() {
    // render_controls(): Sets up a panel of interactive HTML elements, including
    // buttons with key bindings for affecting this scene, and live info readouts.
    this.control_panel.innerHTML += "otter sim:";
    this.new_line();
    this.key_triggered_button("Draw otter", [], () => {
      this.draw_otter = true;
    });
    this.new_line();
    this.key_triggered_button("Spawn shell", [], () => {
      this.random_shell_spawn();
    });
    this.key_triggered_button("Otter grabs shell", [], () => {
      if (this.shell_positions.length == 0) {
        this.otter_state = otter_states.IDLE;
        return;
      }
      this.otter_state = otter_states.GRAB_SHELL;
      // target first shell
      this.target_shell_location = this.shell_positions[0];
      // ensure otter model is initialized with current theta before querying end effectors
      this.otter._apply_joint_angles();
      // check which end effector is closer to shell and set target end effector index accordingly
      const right_arm_position = this.otter._get_end_effector_position(RIGHT_ARM);
      const left_arm_position = this.otter._get_end_effector_position(LEFT_ARM);
      const distance_to_right_arm = right_arm_position.minus(this.target_shell_location).norm();
      const distance_to_left_arm = left_arm_position.minus(this.target_shell_location).norm();
      if (distance_to_right_arm < distance_to_left_arm) {
        this.target_end_effector = RIGHT_ARM;
        console.log("targeting right arm");
      }
      else {
        this.target_end_effector = LEFT_ARM;
        console.log("targeting left arm");
      }

      this.otter_start_grab_shell = this.uniforms.animation_time / 1000;
    });
    this.new_line();
    this.new_line();
    this.key_triggered_button("Draw infinity spline", [], () =>
      this.draw_infinity_spline(),
    );
    this.new_line();
    this.key_triggered_button("Draw wave spline", [], () =>
      this.draw_wave_spline(),
    );
    this.new_line();
    this.key_triggered_button("Draw drift spline", [], () =>
      this.draw_drift_spline(),
    );
    this.new_line();
    this.key_triggered_button("Clear spline", [], () => {
      this.draw_spline = false;
      this.spline = null;
      this.curve = null;
    });
    

    /* Some code for your reference
    this.key_triggered_button( "Copy input", [ "c" ], function() {
      let text = document.getElementById("input").value;
      console.log(text);
      document.getElementById("output").value = text;
    } );
    this.new_line();
    this.key_triggered_button( "Relocate", [ "r" ], function() {
      let text = document.getElementById("input").value;
      const words = text.split(' ');
      if (words.length >= 3) {
        const x = parseFloat(words[0]);
        const y = parseFloat(words[1]);
        const z = parseFloat(words[2]);
        this.ball_location = vec3(x, y, z)
        document.getElementById("output").value = "success";
      }
      else {
        document.getElementById("output").value = "invalid input";
      }
    } );
     */
  }

  draw_infinity_spline() {
    this.spline = infinity_spline();
    this.curve = new Curve_shape((t) => this.spline.get_position(t), 200);
    this.draw_spline = true;
  }

  draw_wave_spline() {
    this.spline = wave_spline(-1 / 2, 0, 5, 5);
    this.curve = new Curve_shape((t) => this.spline.get_position(t), 200);
    this.draw_spline = true;
  }

  draw_drift_spline() {
    this.spline = drift_spline();
    this.curve = new Curve_shape((t) => this.spline.get_position(t), 200);
    this.draw_spline = true;
  }

  random_shell_spawn() {
    // spawn shell near otter's arm at resting position
    // randomize x and z within a certain range, keep y constant
    let x = 1;
    let y = 1;
    let z = -1.15;
    this.shell_positions.push(vec3(x, y, z));
    this.draw_shells.push(true);
  }
}
