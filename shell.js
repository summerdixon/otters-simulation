
import {tiny, defs} from './examples/common.js';

// Pull these names into this module's scope for convenience:
const { vec3, vec4, color, Mat4, Shape, Material, Shader, Texture, Component } = tiny;

export class Sun_Halo_Shader extends Shader {
    update_GPU(context, gpu_addresses, uniforms, model_transform, material) {
        const PCM = uniforms.projection_transform.times(uniforms.camera_inverse).times(model_transform);
        context.uniformMatrix4fv(gpu_addresses.model_transform, false, Mat4.flatten_2D_to_1D(model_transform.transposed()));
        context.uniformMatrix4fv(gpu_addresses.projection_camera_model_transform, false, Mat4.flatten_2D_to_1D(PCM.transposed()));
        
        // Pass the camera position to calculate the View Vector
        const camera_center = uniforms.camera_transform.times(vec4(0, 0, 0, 1)).to3();
        context.uniform3fv(gpu_addresses.camera_center, camera_center);
        context.uniform4fv(gpu_addresses.sun_color, material.color);
    }

    vertex_glsl_code() {
        return `
        precision mediump float;
        attribute vec3 position; attribute vec3 normal;
        uniform mat4 model_transform; uniform mat4 projection_camera_model_transform;
        varying vec3 v_normal; varying vec3 v_world_pos;
        
        void main() {
            // Get the world-space normal and position for the fragment shader
            v_normal = normalize(mat3(model_transform) * normal);
            v_world_pos = (model_transform * vec4(position, 1.0)).xyz;
            gl_Position = projection_camera_model_transform * vec4(position, 1.0);
        }`;
    }

    fragment_glsl_code() {
        return `
        precision mediump float;
        uniform vec3 camera_center; uniform vec4 sun_color;
        varying vec3 v_normal; varying vec3 v_world_pos;
        
        void main() {
            vec3 N = normalize(v_normal);
            vec3 V = normalize(camera_center - v_world_pos);
            
            // The magic math: 1.0 at center, 0.0 at the edges
            float edge_glow = dot(N, V);
            
            // Smooth the falloff. Lower power = bigger halo, higher power = sharper edge
            float intensity = pow(max(edge_glow, 0.0), 2.0);
            
            // Output the color with the modified transparency
            gl_FragColor = vec4(sun_color.rgb, sun_color.a * intensity);
        }`;
    }
}

export class Shell_Particle {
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

export class Shell_Shard extends Shape {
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

export
const Shell_base = defs.Shell_base =
    class Shell_base extends Component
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
          'shell': new defs.Shape_From_File("assets/shell.obj"),
          'shard': new Shell_Shard() };
          

        // materials
        const phong = new defs.Phong_Shader();
        const tex_phong = new defs.Textured_Phong();
        this.materials = {};
        this.materials.plastic = { shader: phong, ambient: 0.5, diffusivity: 1, specularity: 1, color: color( 1,1,.9,1 ) }
        this.materials.metal   = { shader: phong, ambient: .2, diffusivity: 1, specularity:  1, color: color( .9,.5,.9,1 ) }
        this.materials.rgb = { shader: tex_phong, ambient: .5, texture: new Texture( "assets/rgb.jpg" ) }
        this.materials.sky = { shader: phong, ambient: 1.0, diffusivity: 0.0, specularity: 0.0, color: color(0.55, 0.75, 1.0, 1.0) }
        this.materials.sun = { shader: phong, ambient: 0.5, diffusivity: 0.2, specularity: 0.0, color: color(1.0, 0.98, 0.75, 0.1) }
        this.materials.sun_halo = { shader: new Sun_Halo_Shader(), color: color(1.0, 2, 0.3, 0.8) };
        this.materials.sunset = { shader: tex_phong, ambient: 1.0, diffusivity: 0.0, specularity: 0.0, color: color(0, 0, 0, 1), texture: new Texture("assets/sunset.png") }

        this.ball_location = vec3(1, 1, 1);
        this.ball_radius = 0.25;

        // light
        this.sun_dir = vec4(0.0, 5.0, 7.0, 0.0);
        this.sun_color = color(1, 1, 1, 1);
        this.sun_intensity = 2500;
        this.sun_pos = vec3(20, 20, 20);

        // shell
        this.is_exploded = false;
        this.particles = [];
        this.shell_position = vec3(0, 5, 0);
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

        this.uniforms.lights = [defs.Phong_Shader.light_source(vec4(this.sun_pos[0], this.sun_pos[1], this.sun_pos[2], 0.0), this.sun_color, this.sun_intensity)];

        this.shapes.axis.draw(caller, this.uniforms, Mat4.identity(), this.materials.rgb);

        this.clamp_camera();
      }
    }


export class Shell extends Shell_base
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
    this.shapes.ball.draw( caller, this.uniforms, ball_transform, { ...this.materials.metal, color: blue } );

    // draw sky
    const sky_transform = Mat4.translation(0, this.GROUND_Y, 0).times(Mat4.scale(-this.SKY_RADIUS, this.SKY_RADIUS, this.SKY_RADIUS));
    this.shapes.ball.draw(caller, this.uniforms, sky_transform, this.materials.sunset);

    // draw sun
    const sun_transform = Mat4.translation(this.sun_pos[0], this.sun_pos[1], this.sun_pos[2]).times(Mat4.scale(5, 5, 5));
    this.shapes.ball.draw(caller, this.uniforms, sun_transform, this.materials.sun);
    const halo_transform = Mat4.translation(this.sun_pos[0], this.sun_pos[1], this.sun_pos[2]).times(Mat4.scale(6, 6, 6));
    this.shapes.ball.draw(caller, this.uniforms, halo_transform, this.materials.sun_halo);

    // shell explosion
    const dt = this.dt ? (t - this.last_t) : 1/60; // 60 fps as used before
    this.last_t = t;
    this.dt = dt;

    if (!this.is_exploded) {
        // shell has not exploded - draw as normal
        let shell_transform = Mat4.translation(this.shell_position[0], this.shell_position[1], this.shell_position[2]);
        this.shapes.shell.draw(caller, this.uniforms, shell_transform, this.materials.plastic);
    } else {
        // filter out dead particles
        this.particles = this.particles.filter(p => p.life > 0);
        
        for (let p of this.particles) {
            p.update(dt);
            // stop particles from falling through the floor - maybe disregard once we integrate this into ocean scene
            if (p.position[1] < this.GROUND_Y + p.scale) {
                p.position[1] = this.GROUND_Y + p.scale;
                p.velocity[1] *= -0.5; // bounce
                p.velocity[0] *= 0.8; // friction
                p.velocity[2] *= 0.8;
            }
            let p_transform = Mat4.translation(p.position[0], p.position[1], p.position[2]).times(Mat4.rotation(p.rot_angle, p.rot_axis[0], p.rot_axis[1], p.rot_axis[2])).times(Mat4.scale(p.scale, p.scale, p.scale));
            let p_color = color(p.color[0], p.color[1], p.color[2], Math.max(0, p.life)); // fade out alpha based on particle life
            this.shapes.shard.draw(caller, this.uniforms, p_transform, { ...this.materials.plastic, color: p_color }); // use custom shard class to render particles
        }
    }
  }

  render_controls()
  {                                 // render_controls(): Sets up a panel of interactive HTML elements, including
    // buttons with key bindings for affecting this scene, and live info readouts.
    this.control_panel.innerHTML += "Shell test:";
    this.key_triggered_button("Explode shell", ['e'], () => { if (!this.is_exploded) { this.is_exploded = true; for(let i = 0; i < 15; i++) { this.particles.push(new Shell_Particle(this.shell_position, color(1, 1, 1, 1))); }}});
    // this.new_line();
    // this.key_triggered_button( "Parse Commands", [], this.parse_commands );
    // this.new_line();
    // this.key_triggered_button( "Draw", [], this.update_scene );
    // this.new_line();
  }
}
