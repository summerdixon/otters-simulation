import {tiny, defs} from './examples/common.js';

const {
    vec3, vec4, color, Mat4,
    Shape, Shader, Texture, Component
} = tiny;

// ─── 1. OCEAN GRID SHAPE ────────────────────────────────────────────────────
class Ocean_Grid extends Shape {
    constructor(rows = 120, cols = 120, size = 100) {
        super("position", "normal", "texture_coord");
        for (let r = 0; r <= rows; r++) {
            for (let c = 0; c <= cols; c++) {
                const x = (c / cols - 0.5) * size;
                const z = (r / rows - 0.5) * size;
                this.arrays.position.push(vec3(x, 0, z));
                this.arrays.normal.push(vec3(0, 1, 0));
                this.arrays.texture_coord.push([c / cols, r / rows]);
            }
        }
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const i = r * (cols + 1) + c;
                this.indices.push(i, i + 1, i + cols + 1, i + 1, i + cols + 2, i + cols + 1);
            }
        }
    }
}

// ─── 2. OCEAN SHADERS ───────────────────────────────────────────────────────
class Ocean_Shader extends Shader {
    update_GPU(context, gpu_addresses, uniforms, model_transform, material) {
        const [P, C, M] = [uniforms.projection_transform, uniforms.camera_inverse, model_transform];
        const PCM = P.times(C).times(M);
        context.uniformMatrix4fv(gpu_addresses.model_transform, false, Mat4.flatten_2D_to_1D(M.transposed()));
        context.uniformMatrix4fv(gpu_addresses.projection_camera_model_transform, false, Mat4.flatten_2D_to_1D(PCM.transposed()));
        context.uniform1f(gpu_addresses.animation_time, uniforms.animation_time / 1000);
        context.uniform1fv(gpu_addresses.wave_amp, material.wave_amp);
        context.uniform1fv(gpu_addresses.wave_freq, material.wave_freq);
        context.uniform1fv(gpu_addresses.wave_speed, material.wave_speed);
        context.uniform1fv(gpu_addresses.wave_steep, material.wave_steep);
        context.uniform2fv(gpu_addresses.wave_dir, material.wave_dir);
        context.uniform3fv(gpu_addresses.sun_dir, material.sun_dir);
        context.uniform3fv(gpu_addresses.sun_color, material.sun_color);
        context.uniform3fv(gpu_addresses.water_deep, material.water_deep);
        context.uniform3fv(gpu_addresses.water_mid, material.water_mid);
        context.uniform3fv(gpu_addresses.camera_center, uniforms.camera_transform.times(vec4(0, 0, 0, 1)).to3());
    }
    vertex_glsl_code() {
        return /* glsl */`
        precision mediump float;
        #define N 4
        attribute vec3 position; attribute vec3 normal; attribute vec2 texture_coord;
        uniform mat4 model_transform; uniform mat4 projection_camera_model_transform; uniform float animation_time;
        uniform float wave_amp[N]; uniform float wave_freq[N]; uniform float wave_speed[N]; uniform float wave_steep[N]; uniform vec2 wave_dir[N];
        varying vec3 v_world_pos; varying vec3 v_normal; varying float v_height;

        vec3 gerstner(vec3 p, float A, float freq, float speed, float steep, vec2 dir) {
            if (A < 0.001) return vec3(0.0);
            float k = freq; float phi = speed * k;
            float dot_xz = dot(dir, p.xz);
            float theta = k * dot_xz - phi * animation_time;
            float c = cos(theta); float s = sin(theta);
            float Q = steep / (float(N) * k * A + 0.001);
            return vec3(dir.x * Q * A * c, A * s, dir.y * Q * A * c);
        }
        void main() {
            vec3 p = position; vec3 disp = vec3(0.0);
            for (int i = 0; i < N; i++) { disp += gerstner(p, wave_amp[i], wave_freq[i], wave_speed[i], wave_steep[i], wave_dir[i]); }
            p += disp; v_height = disp.y;
            float eps = 0.5;
            vec3 px = position + vec3(eps, 0.0, 0.0); vec3 pz = position + vec3(0.0, 0.0, eps);
            vec3 dispX = vec3(0.0), dispZ = vec3(0.0);
            for (int i = 0; i < N; i++) {
                dispX += gerstner(px, wave_amp[i], wave_freq[i], wave_speed[i], wave_steep[i], wave_dir[i]);
                dispZ += gerstner(pz, wave_amp[i], wave_freq[i], wave_speed[i], wave_steep[i], wave_dir[i]);
            }
            vec3 tangX = normalize((px + dispX) - p); vec3 tangZ = normalize((pz + dispZ) - p);
            v_normal = normalize(cross(tangZ, tangX));
            v_world_pos = (model_transform * vec4(p, 1.0)).xyz;
            gl_Position = projection_camera_model_transform * vec4(p, 1.0);
        }`;
    }
    fragment_glsl_code() {
        return /* glsl */`
        precision mediump float;
        uniform vec3 sun_dir; uniform vec3 sun_color; uniform vec3 water_deep; uniform vec3 water_mid; uniform vec3 camera_center;
        varying vec3 v_world_pos; varying vec3 v_normal; varying float v_height;
        
        void main() {
            vec3 N = normalize(v_normal); 
            if (!gl_FrontFacing) { N = -N; }
            vec3 V = normalize(camera_center - v_world_pos);
            vec3 L = normalize(sun_dir); vec3 H = normalize(L + V);
            
            float dist = length(camera_center - v_world_pos);
            float fog_factor = clamp((dist - 15.0) / 80.0, 0.0, 1.0);
            vec3 fog_color = vec3(0.0, 0.45, 0.65); 
            
            if (camera_center.y < v_world_pos.y) {
                float spec = pow(max(dot(N, H), 0.0), 60.0);
                vec3 col = vec3(0.2, 0.6, 0.7) + (sun_color * spec * 2.0); 
                col = mix(col, fog_color, fog_factor); 
                gl_FragColor = vec4(col, 0.9); 
            } else {
                float t = clamp((v_height + 1.0) / 2.5, 0.0, 1.0);
                vec3 col = mix(water_deep, water_mid, t);
                float diff = max(dot(N, L), 0.0); col += water_mid * diff * 0.35;
                float spec = pow(max(dot(N, H), 0.0), 120.0); col += sun_color * spec * 3.0;
                float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);
                vec3 sky_col = mix(vec3(0.55, 0.78, 1.0), vec3(0.9, 0.55, 0.2), 0.55);
                col = mix(col, sky_col, fresnel * 0.55);
                float foam = smoothstep(0.55, 1.2, v_height); col = mix(col, vec3(1.0), foam * 0.3);
                gl_FragColor = vec4(col, 0.85); 
            }
        }`;
    }
}

class Caustic_Seabed_Shader extends Shader {
    update_GPU(context, gpu_addresses, uniforms, model_transform, material) {
        const PCM = uniforms.projection_transform.times(uniforms.camera_inverse).times(model_transform);
        context.uniformMatrix4fv(gpu_addresses.model_transform, false, Mat4.flatten_2D_to_1D(model_transform.transposed()));
        context.uniformMatrix4fv(gpu_addresses.projection_camera_model_transform, false, Mat4.flatten_2D_to_1D(PCM.transposed()));
        context.uniform1f(gpu_addresses.animation_time, uniforms.animation_time / 1000);
        context.uniform3fv(gpu_addresses.camera_center, uniforms.camera_transform.times(vec4(0, 0, 0, 1)).to3());
    }
    vertex_glsl_code() {
        return `
        precision mediump float;
        attribute vec3 position; attribute vec3 normal; attribute vec2 texture_coord;
        uniform mat4 model_transform; uniform mat4 projection_camera_model_transform;
        varying vec3 v_world_pos; varying vec3 v_normal;
        void main() {
            v_world_pos = (model_transform * vec4(position, 1.0)).xyz;
            v_normal = normalize(mat3(model_transform) * normal);
            gl_Position = projection_camera_model_transform * vec4(position, 1.0);
        }`;
    }
    fragment_glsl_code() {
        return `
        precision mediump float;
        uniform float animation_time;
        uniform vec3 camera_center;
        varying vec3 v_world_pos; varying vec3 v_normal;
        
        void main() {
            vec3 sand_color = vec3(0.4, 0.6, 0.7); 
            float scale = 0.5; float t = animation_time * 1.5;
            float c1 = sin(v_world_pos.x * scale + t) + cos(v_world_pos.z * scale + t);
            float c2 = sin(v_world_pos.x * scale * 1.5 - t * 0.8) + cos(v_world_pos.z * scale * 1.5 + t * 0.9);
            float caustics = max(0.0, (c1 * c2)); caustics = pow(caustics, 1.5);
            vec3 final_color = sand_color + vec3(0.5, 0.9, 1.0) * caustics * 0.5;
            float dist = length(camera_center - v_world_pos);
            float fog_factor = clamp((dist - 20.0) / 60.0, 0.0, 1.0);
            vec3 fog_color = vec3(0.0, 0.45, 0.65); 
            final_color = mix(final_color, fog_color, fog_factor);
            gl_FragColor = vec4(final_color, 1.0);
        }`;
    }
}

// ─── 3. WAVE MATH HELPERS ──────────────────────────────────────────────────
function gerstner_height(x, z, t, waves) {
    let y = 0;
    for (const w of waves) {
        const len = Math.hypot(w.dir[0], w.dir[1]);
        const dir_x = w.dir[0] / len; const dir_z = w.dir[1] / len;
        const dot_xz = dir_x * x + dir_z * z;
        y += w.amp * Math.sin(w.freq * dot_xz - w.speed * w.freq * t);
    }
    return y;
}

// horizontal dimensions
function gerstner_sway(x, z, t, waves) {
    let sway_x = 0;
    let sway_z = 0;
    for (const w of waves) {
        const len = Math.hypot(w.dir[0], w.dir[1]);
        const dir_x = w.dir[0] / len; const dir_z = w.dir[1] / len;
        const dot_xz = dir_x * x + dir_z * z;
        const theta = w.freq * dot_xz - w.speed * w.freq * t;
        const tilt_force = w.amp * Math.cos(theta) * 0.15; // 0.15 is spring stiffness multiplier
        sway_x += dir_x * tilt_force;
        sway_z += dir_z * tilt_force;
    }
    return { x: sway_x, z: sway_z };
}

// new function to reflect mass spring damper forces
function get_wave_force(x, z, t, waves) {
    let force_x = 0;
    let force_z = 0;
    for (const w of waves) 
    {
        // need to get hypotenuse
        const len = Math.hypot(w.dir[0], w.dir[1]);
        const dir_x = w.dir[0]/len; 
        const dir_z = w.dir[1]/len;
        const dot_xz = dir_x*x + dir_z*z;
        const theta = w.freq*dot_xz - w.speed*w.freq*t;
        
        // pushing force the water applies to the kelp
        const push = w.amp*Math.cos(theta)*0.5; 
        force_x += dir_x*push;
        force_z += dir_z*push;
    }
    return {x: force_x, z: force_z};
}

// ─── 4. MAIN SCENE ──────────────────────────────────────────────────────────
export class Ocean_Kelp_Scene extends Component {
    init() {
        this.initial_camera_location = Mat4.look_at(vec3(0, 15, 60), vec3(0, 0, 0), vec3(0, 1, 0));
        this.waves = [
            { amp: 1.2, freq: 0.22, speed: 0.8, steep: 0.5, dir: [1.0, 0.2] },
            { amp: 0.8, freq: 0.35, speed: 1.1, steep: 0.4, dir: [-0.7, 0.7] },
            { amp: 0.5, freq: 0.50, speed: 1.4, steep: 0.3, dir: [0.5, -0.5] },
            { amp: 0.3, freq: 0.70, speed: 1.8, steep: 0.2, dir: [0.2, 1.0] },
        ];
        
        this.shapes = {
            ocean: new Ocean_Grid(150, 150, 1000),
            seabed: new defs.Cube(), 
            torus: new defs.Torus(20, 40),
            sphere: new defs.Subdivision_Sphere(4),
            ball: new defs.Subdivision_Sphere(4),
            kelp: new defs.Shape_From_File("assets/kelp.obj")
        };
        
        this.ocean_shader = new Ocean_Shader();
        this.phong = new defs.Phong_Shader();
        this.caustic_seabed_shader = new Caustic_Seabed_Shader();
        
        this.torus_material = { shader: this.phong, color: color(0.73, 0.13, 0.13, 1), ambient: 0.25, diffusivity: 0.8, specularity: 0.5 };
        this.materials = {
            metal: { shader: this.phong, ambient: 0.2, diffusivity: 1, specularity: 1, color: color(0, 0, 1, 1) },
            caustic_sand: { shader: this.caustic_seabed_shader },
            kelp: { shader: this.phong, ambient: 0.4, diffusivity: 0.8, specularity: 0.2, color: color(0.1, 0.6, 0.2, 1.0) },
            sun: { shader: this.phong, color: color(1, 0.88, 0.4, 1), ambient: 1.0, diffusivity: 0, specularity: 0 }
        };
        
        this.otter_position = vec3(3, 0, 2);
        this.sun_color = color(1, 0.9, 0.7, 1);

        // let the user control how many kelp models spawn
        this.kelp_forest = [];
        this.stretch_coeff = 0;
    }

    spawn_kelp() {
        const x = (Math.random()-0.5)*100;
        const z = (Math.random()-0.5)*100;
        const scale = 2.0+(Math.random()*2.5);
        const rotation = Math.random()*Math.PI*2;
        
        // keep track of current rotational angles and velocities
        this.kelp_forest.push({x, z, scale, rotation, sway_x: 0, sway_z: 0, vel_x: 0,  vel_z: 0});
    }

    render_controls() {
        this.key_triggered_button("Wave 1 amp +", ['1'], () => this.waves[0].amp = Math.min(3, this.waves[0].amp + 0.1));
        this.key_triggered_button("Wave 1 amp -", ['2'], () => this.waves[0].amp = Math.max(0.05, this.waves[0].amp - 0.1));
        this.new_line();
        this.key_triggered_button("Wave 2 amp +", ['3'], () => this.waves[1].amp = Math.min(3, this.waves[1].amp + 0.1));
        this.key_triggered_button("Wave 2 amp -", ['4'], () => this.waves[1].amp = Math.max(0.05, this.waves[1].amp - 0.1));
        this.new_line();
        this.key_triggered_button("Speed +", ['+'], () => { for (const w of this.waves) w.speed = Math.min(4, w.speed + 0.1); });
        this.key_triggered_button("Speed -", ['-'], () => { for (const w of this.waves) w.speed = Math.max(0.05, w.speed - 0.1); });
        this.new_line();
        this.key_triggered_button("Spawn Kelp", ['k'], () => this.spawn_kelp());
        this.new_line();
        this.key_triggered_button("Stretch coeff +", ['5'], () => {if (this.stretch_coeff <= 0.95) this.stretch_coeff += 0.05});
        this.new_line();
        this.key_triggered_button("Stretch coeff -", ['6'], () => {if (this.stretch_coeff >= 0.05) this.stretch_coeff -= 0.05;});
    }

    // PASSED SUN POS TO SYNC WATER REFLECTIONS
    get_ocean_material(t, sun_pos) {
        const w = this.waves;
        // Calculate the vector pointing directly at the sun for the shader
        const dist = Math.hypot(sun_pos[0], sun_pos[1], sun_pos[2]);
        const sun_dir_normalized = [sun_pos[0]/dist, sun_pos[1]/dist, sun_pos[2]/dist];

        return {
            wave_amp: w.map(x => x.amp), wave_freq: w.map(x => x.freq), wave_speed: w.map(x => x.speed), wave_steep: w.map(x => x.steep),
            wave_dir: w.flatMap(x => { const len = Math.hypot(x.dir[0], x.dir[1]); return [x.dir[0] / len, x.dir[1] / len]; }),
            sun_dir: sun_dir_normalized, 
            sun_color: [1.0, 0.85, 0.5], water_deep: [0.04, 0.10, 0.22], water_mid: [0.08, 0.22, 0.42],
        };
    }

    render_animation(caller) {
        const t = this.uniforms.animation_time / 1000;
        const gl = caller.context;

        if (!caller.controls) {
            this.animated_children.push(caller.controls = new defs.Movement_Controls({ uniforms: this.uniforms }));
            caller.controls.add_mouse_controls(caller.canvas);
            Shader.assign_camera(this.initial_camera_location, this.uniforms);
        }

        this.uniforms.projection_transform = Mat4.perspective(Math.PI / 3, caller.width / caller.height, 0.5, 500);

        const camera_pos = this.uniforms.camera_transform.times(vec4(0, 0, 0, 1)).to3();
        const wave_height_at_camera = gerstner_height(camera_pos[0], camera_pos[2], t, this.waves);
        const is_underwater = camera_pos[1] < (wave_height_at_camera + 0.2); 

        if (is_underwater) { gl.clearColor(0.0, 0.45, 0.65, 1.0); } 
        else { gl.clearColor(0.85, 0.65, 0.55, 1.0); }

        const angle = t * 0.05;
        this.sun_pos = vec3(140*Math.cos(angle), 28, 140*Math.sin(angle));

        this.uniforms.lights = [
            defs.Phong_Shader.light_source(vec4(this.sun_pos[0], this.sun_pos[1], this.sun_pos[2], 1.0), this.sun_color, 200000),
            defs.Phong_Shader.light_source(vec4(-10, 10, 10, 1.0), color(0.4, 0.6, 1, 1), 10000)
        ];

        const sun_transform = Mat4.translation(this.sun_pos[0], this.sun_pos[1], this.sun_pos[2]).times(Mat4.scale(6, 6, 6));
        this.shapes.ball.draw(caller, this.uniforms, sun_transform, this.materials.sun);

        const seabed_y = -30; 
        const seabed_T = Mat4.translation(0, seabed_y, 0).times(Mat4.scale(100, 1, 100));
        this.shapes.seabed.draw(caller, this.uniforms, seabed_T, this.materials.caustic_sand);

        const tx = -2, tz = -1;
        const ty = gerstner_height(tx, tz, t, this.waves);
        const torus_T = Mat4.translation(tx, ty + 0.4, tz).times(Mat4.rotation(Math.PI / 2, 1, 0, 0)).times(Mat4.rotation(0.25 * Math.sin(t * 0.7), 1, 0, 0)).times(Mat4.rotation(0.18 * Math.cos(t * 0.5), 0, 0, 1)).times(Mat4.scale(1.4, 1.4, 0.55));
        this.shapes.torus.draw(caller, this.uniforms, torus_T, this.torus_material);

        const otter_x = this.otter_position[0], otter_z = this.otter_position[2];
        const otter_y = gerstner_height(otter_x, otter_z, t, this.waves);
        const ball_transform = Mat4.translation(otter_x, otter_y + 0.25, otter_z).times(Mat4.scale(0.5, 0.5, 0.5));
        this.shapes.ball.draw(caller, this.uniforms, ball_transform, this.materials.metal);

        const dt = this.dt ? (t-this.last_t) : 1/60; 
        this.last_t = t;
        this.dt = dt;

        for (const kelp of this.kelp_forest) {
            const kelp_y = gerstner_height(kelp.x, kelp.z, t, this.waves);
            
            // F_wave
            const wave_force = get_wave_force(kelp.x, kelp.z, t, this.waves);
            
            // set constants
            const mass = 1.0;
            const k = 8.0;
            const c = 2.0;
            
            // forces F = F_wave-kx-cv
            const total_force_x = wave_force.x - (k*kelp.sway_x) - (c*kelp.vel_x);
            const total_force_z = wave_force.z - (k*kelp.sway_z) - (c*kelp.vel_z);
            
            // velocity
            kelp.vel_x += (total_force_x/mass)*dt;
            kelp.vel_z += (total_force_z/mass)*dt;
            
            // position
            kelp.sway_x += kelp.vel_x*dt;
            kelp.sway_z += kelp.vel_z*dt;

            const stretch = 1.0 + this.stretch_coeff * Math.sin(t*2.0+kelp.x+kelp.z);

            let kelp_transform = Mat4.identity();
            kelp_transform = kelp_transform.times(Mat4.translation(kelp.x, kelp_y-0.5, kelp.z)); 
            kelp_transform = kelp_transform.times(Mat4.rotation(Math.PI/2, 1, 0, 0)); 
            kelp_transform = kelp_transform.times(Mat4.rotation(kelp.rotation, 0, 0, 1)); 
            kelp_transform = kelp_transform.times(Mat4.rotation(kelp.sway_z, 1, 0, 0)); 
            kelp_transform = kelp_transform.times(Mat4.rotation(-kelp.sway_x, 0, 0, 1)); 
            kelp_transform = kelp_transform.times(Mat4.scale(kelp.scale, kelp.scale*stretch, kelp.scale)); 

            this.shapes.kelp.draw(caller, this.uniforms, kelp_transform, this.materials.kelp);
        }

        this.shapes.ocean.draw(caller, this.uniforms, Mat4.identity(), { shader: this.ocean_shader, ...this.get_ocean_material(t, this.sun_pos) });
    }
}

// export to be used in the merged scene
export class Kelp_Forest extends Component {
    init() {
        this.shapes = {
            kelp: new defs.Shape_From_File("assets/kelp.obj")
        };

        const phong = new defs.Phong_Shader();
        
        this.materials = {
            kelp: { shader: phong, ambient: 0.4, diffusivity: 0.8, specularity: 0.2, color: color(0.2, 0.4, 0.1, 1.0) },
        };
        
        // let the user control how many kelp models spawn
        this.kelp_forest = [];
        this.stretch_coeff = 0.2;
        this.last_t = 0;
    }

    spawn_kelp() {
        let x = (Math.random()-0.5)*100;
        let z = (Math.random()-0.5)*100;

        // push kelp out so they don't hit otters
        if (x < 100 && x > 0)
            x += Math.random()*100;
        if (x > -100 && x < 0)
            x -= Math.random()*100;
        if (z < 100)
            z += Math.random()*100;
        if (z > -100 && z < 0)
            z -= Math.random()*100;

        const scale = 2.0+(Math.random()*2.5);
        const rotation = Math.random()*Math.PI*2;
        
        // keep track of current rotational angles and velocities
        this.kelp_forest.push({x, z, scale, rotation, sway_x: 0, sway_z: 0, vel_x: 0,  vel_z: 0});
    }

    draw(caller, uniforms, waves) {
        const t = uniforms.animation_time / 1000;
        const dt = this.dt ? (t - this.last_t) : 1/60; 
        this.last_t = t;
        this.dt = dt;

        for (const kelp of this.kelp_forest) {
            const kelp_y = gerstner_height(kelp.x, kelp.z, t, waves);
            
            // F_wave
            const wave_force = get_wave_force(kelp.x, kelp.z, t, waves);
            
            // set constants
            const mass = 1.0;
            const k = 8.0;
            const c = 2.0;
            
            // forces F = F_wave-kx-cv
            const total_force_x = wave_force.x - (k*kelp.sway_x) - (c*kelp.vel_x);
            const total_force_z = wave_force.z - (k*kelp.sway_z) - (c*kelp.vel_z);
            
            // velocity
            kelp.vel_x += (total_force_x/mass)*dt;
            kelp.vel_z += (total_force_z/mass)*dt;
            
            // position
            kelp.sway_x += kelp.vel_x*dt;
            kelp.sway_z += kelp.vel_z*dt;

            const stretch = 1.0 + this.stretch_coeff * Math.sin(t*2.0+kelp.x+kelp.z);

            let kelp_transform = Mat4.identity();
            kelp_transform = kelp_transform.times(Mat4.translation(kelp.x, kelp_y-0.5, kelp.z)); 
            kelp_transform = kelp_transform.times(Mat4.rotation(Math.PI/2, 1, 0, 0)); 
            kelp_transform = kelp_transform.times(Mat4.rotation(kelp.rotation, 0, 0, 1)); 
            kelp_transform = kelp_transform.times(Mat4.rotation(kelp.sway_z, 1, 0, 0)); 
            kelp_transform = kelp_transform.times(Mat4.rotation(-kelp.sway_x, 0, 0, 1)); 
            kelp_transform = kelp_transform.times(Mat4.scale(kelp.scale, kelp.scale*stretch, kelp.scale)); 

            this.shapes.kelp.draw(caller, uniforms, kelp_transform, this.materials.kelp);
        }
    }

}