
import {tiny, defs} from './examples/common.js';

// Pull these names into this module's scope for convenience:
const { vec3, vec4, color, Mat4, Shape, Material, Shader, Texture, Component } = tiny;

export
const Kelp_base = defs.Kelp_base =
    class Kelp_base extends Component
    {                                          
      init()
      {
        console.log("init")

        this.WORLD_HALF_SIZE = 40;
        this.GROUND_Y = 0.0;
        this.SKY_RADIUS = 140;
        this.CAMERA_MIN_Y = this.GROUND_Y + 1.5;
        this.CAMERA_MARGIN = 1.0;

        // constructor(): Scenes begin by populating initial values like the Shapes and Materials they'll need.
        this.hover = this.swarm = false;
        
        // shapes
        this.shapes = { 'box'  : new defs.Cube(),
          'ball' : new defs.Subdivision_Sphere( 4 ),
          'axis' : new defs.Axis_Arrows(),
          'kelp' : new defs.Shape_From_File("assets/kelp.obj")
        };

        // materials
        const phong = new defs.Phong_Shader();
        const tex_phong = new defs.Textured_Phong();
        this.materials = {};
        this.materials.plastic = { shader: phong, ambient: .2, diffusivity: 1, specularity: .5, color: color( .9,.5,.9,1 ) }
        this.materials.metal   = { shader: phong, ambient: .2, diffusivity: 1, specularity:  1, color: color( .9,.5,.9,1 ) }
        this.materials.rgb = { shader: tex_phong, ambient: .5, texture: new Texture( "assets/rgb.jpg" ) }
        this.materials.sky = { shader: phong, ambient: 1.0, diffusivity: 0.0, specularity: 0.0, color: color(0.55, 0.75, 1.0, 1.0) }
        this.materials.sun = { shader: phong, ambient: 1.0, diffusivity: 0.2, specularity: 0.0, color: color(1.0, 0.95, 0.65, 1.0) }
        this.materials.sunset = { shader: tex_phong, ambient: 1.0, diffusivity: 0.0, specularity: 0.0, color: color(0, 0, 0, 1), texture: new Texture("assets/sunset.png") }
        this.materials.kelp = { shader: phong, ambient: 0.4, diffusivity: 0.8, specularity: 0.2, color: color(0.1, 0.6, 0.2, 1.0) }

        this.ball_location = vec3(1, 1, 1);
        this.ball_radius = 0.25;

        // light
        this.sun_dir = vec4(0.0, 5.0, 7.0, 0.0);
        this.sun_color = color(1, 1, 1, 1);
        this.sun_intensity = 200;
        this.sun_pos = vec3(20, 20, 20);
      }

      clamp_to_world_xz(p) {
        const L = this.WORLD_HALF_SIZE - this.CAMERA_MARGIN;
        return vec3(Math.max(-L, Math.min(L, p[0])), p[1], Math.max(-L, Math.min(L, p[2])));
      }
  
      clamp_camera() {
        const view = this.uniforms.camera_inverse;
        if (!view) return;
      
        const cam_to_world = Mat4.inverse(view);
        const cam_pos = vec3(cam_to_world[0][3], cam_to_world[1][3], cam_to_world[2][3]);
        const L = this.WORLD_HALF_SIZE - this.CAMERA_MARGIN;
      
        const clamped = vec3(Math.max(-L, Math.min(L, cam_pos[0])), Math.max(this.CAMERA_MIN_Y, cam_pos[1]), Math.max(-L, Math.min(L, cam_pos[2])));
      
        cam_to_world[0][3] = clamped[0];
        cam_to_world[1][3] = clamped[1];
        cam_to_world[2][3] = clamped[2];
      
        this.uniforms.camera_inverse = Mat4.inverse(cam_to_world);
      }

      render_animation( caller )
      {                                                
        // Setup -- This part sets up the scene's overall camera matrix, projection matrix, and lights:
        if( !caller.controls )
        { this.animated_children.push( caller.controls = new defs.Movement_Controls( { uniforms: this.uniforms } ) );
          caller.controls.add_mouse_controls( caller.canvas );

          const eye = vec3(-10, this.GROUND_Y + 10, -10);
          const at  = vec3(10, this.GROUND_Y + 5, 10);
          const up  = vec3(0, 1, 0);
          const cam = Mat4.look_at(eye, at, up);
          caller.controls.initial_camera_location = cam;
          this.uniforms.camera_inverse = cam;
        }

        this.uniforms.projection_transform = Mat4.perspective(Math.PI/4, caller.width/caller.height, 0.5, this.SKY_RADIUS*3);

        // *** Lights: *** Values of vector or point lights.  They'll be consulted by
        // the shader when coloring shapes.  See Light's class definition for inputs.
        const t = this.t = this.uniforms.animation_time/1000;
        const angle = t*0.05;

        this.sun_pos = vec3(55*Math.cos(angle), 28, 55*Math.sin(angle));

        this.uniforms.lights = [defs.Phong_Shader.light_source(vec4(this.sun_pos[0], this.sun_pos[1], this.sun_pos[2], 1.0), this.sun_color, this.sun_intensity)];

        //this.shapes.axis.draw(caller, this.uniforms, Mat4.identity(), this.materials.rgb);

        this.clamp_camera();
      }
    }


export class Kelp extends Kelp_base
{                                                    
  render_animation( caller )
  {                                                
    // Call the setup code that we left inside the base class:
    super.render_animation( caller );

    const blue = color( 0,0,1,1 ), yellow = color( 1,0.7,0,1 );

    const t = this.t = this.uniforms.animation_time/1000;

    // !!! Draw ground
    let floor_transform = Mat4.translation(0, 0, 0).times(Mat4.scale(10, 0.01, 10));
    this.shapes.box.draw( caller, this.uniforms, floor_transform, { ...this.materials.plastic, color: yellow } );

    // !!! Draw ball (for reference)
    let ball_transform = Mat4.translation(this.ball_location[0], this.ball_location[1], this.ball_location[2])
        .times(Mat4.scale(this.ball_radius, this.ball_radius, this.ball_radius));
    //this.shapes.ball.draw( caller, this.uniforms, ball_transform, { ...this.materials.metal, color: blue } );

    // draw sun
    const sun_transform = Mat4.translation(this.sun_pos[0], this.sun_pos[1], this.sun_pos[2]).times(Mat4.scale(2.8, 2.8, 2.8));
    this.shapes.ball.draw(caller, this.uniforms, sun_transform, this.materials.sun);

    // draw sky
    const sky_transform = Mat4.translation(0, this.GROUND_Y, 0).times(Mat4.scale(-this.SKY_RADIUS, this.SKY_RADIUS, this.SKY_RADIUS));
    this.shapes.ball.draw(caller, this.uniforms, sky_transform, this.materials.sunset);

    // kelp
    // 1. Calculate the wave math
    let stretch = 1.0 + 0.15 * Math.sin(t * 2.0);   // Breathes up and down
    let sway_x  = 0.2 * Math.sin(t * 1.5);          // Rocks forward and back
    let sway_z  = 0.15 * Math.cos(t * 1.2);         // Rocks side to side

    // 2. Build the transformation matrix
    let kelp_transform = Mat4.identity();
    
    // Move it to sit exactly on your floor (x: 0, y: GROUND_Y, z: 0)
    kelp_transform = kelp_transform.times(Mat4.translation(0, this.GROUND_Y, 0));
    
    // Apply the swaying rotations
    kelp_transform = kelp_transform.times(Mat4.rotation(sway_x, 1, 0, 0)); // Pitch
    kelp_transform = kelp_transform.times(Mat4.rotation(sway_z, 0, 0, 1)); // Roll
    
    // Apply the stretching (expanding/contracting on the Y axis)
    kelp_transform = kelp_transform.times(Mat4.scale(1, stretch, 1)); 

    // 3. Draw the shape
    this.shapes.kelp.draw(caller, this.uniforms, kelp_transform, this.materials.kelp);
  }

  render_controls()
  {                                 // render_controls(): Sets up a panel of interactive HTML elements, including
    // buttons with key bindings for affecting this scene, and live info readouts.
    this.control_panel.innerHTML += "Assignment One:";
    // this.new_line();
    // this.key_triggered_button( "Parse Commands", [], this.parse_commands );
    // this.new_line();
    // this.key_triggered_button( "Draw", [], this.update_scene );
    // this.new_line();
  }
}