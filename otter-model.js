import {tiny, defs} from './examples/common.js';
import { create, all } from 'https://cdn.jsdelivr.net/npm/mathjs@15.1.1/+esm'
import { Shape_From_File as Base_Shape_From_File } from './examples/obj-file-demo.js';


// Pull these names into this module's scope for convenience:
const { vec, vec3, vec4, color, Mat4, Shape, Material, Shader, Texture, Component } = tiny;

const mathjs = create(all);

export const RIGHT_ARM = 0;
export const LEFT_ARM = 1;
const IK_DOF_INDICES = [/*0, 1, 2, 3, 4, 5,*/ 6, 7, 8, 9, 10, 11];

class Shape_From_File_No_Normalize extends Base_Shape_From_File {
    parse_into_mesh(data) {
        var verts = [], vertNormals = [], textures = [], unpacked = {};

        unpacked.verts = [];        unpacked.norms = [];    unpacked.textures = [];
        unpacked.hashindices = {};  unpacked.indices = [];  unpacked.index = 0;

        var lines = data.split('\n');

        var VERTEX_RE = /^v\s/;    var NORMAL_RE = /^vn\s/;    var TEXTURE_RE = /^vt\s/;
        var FACE_RE = /^f\s/;      var WHITESPACE_RE = /\s+/;

        for (var i = 0; i < lines.length; i++) {
            var line = lines[i].trim();
            var elements = line.split(WHITESPACE_RE);
            elements.shift();

            if      (VERTEX_RE.test(line))   verts.push.apply(verts, elements);
            else if (NORMAL_RE.test(line))   vertNormals.push.apply(vertNormals, elements);
            else if (TEXTURE_RE.test(line))  textures.push.apply(textures, elements);
            else if (FACE_RE.test(line)) {
                var quad = false;
                for (var j = 0, eleLen = elements.length; j < eleLen; j++) {
                    if(j === 3 && !quad) {  j = 2;  quad = true;  }
                    if(elements[j] in unpacked.hashindices)
                        unpacked.indices.push(unpacked.hashindices[elements[j]]);
                    else {
                        var vertex = elements[ j ].split( '/' );

                        unpacked.verts.push(+verts[(vertex[0] - 1) * 3 + 0]);
                        unpacked.verts.push(+verts[(vertex[0] - 1) * 3 + 1]);
                        unpacked.verts.push(+verts[(vertex[0] - 1) * 3 + 2]);

                        if (textures.length) {
                            unpacked.textures.push(+textures[((vertex[1] - 1) || vertex[0]) * 2 + 0]);
                            unpacked.textures.push(+textures[((vertex[1] - 1) || vertex[0]) * 2 + 1]);
                        }

                        unpacked.norms.push(+vertNormals[((vertex[2] - 1) || vertex[0]) * 3 + 0]);
                        unpacked.norms.push(+vertNormals[((vertex[2] - 1) || vertex[0]) * 3 + 1]);
                        unpacked.norms.push(+vertNormals[((vertex[2] - 1) || vertex[0]) * 3 + 2]);

                        unpacked.hashindices[elements[j]] = unpacked.index;
                        unpacked.indices.push(unpacked.index);
                        unpacked.index += 1;
                    }
                    if(j === 3 && quad) unpacked.indices.push(unpacked.hashindices[elements[0]]);
                }
            }
        }

        const { verts: unpackedVerts, norms, textures: unpackedTextures } = unpacked;
        for (var j = 0; j < unpackedVerts.length / 3; j++) {
            this.arrays.position.push(vec3(unpackedVerts[3 * j], unpackedVerts[3 * j + 1], unpackedVerts[3 * j + 2]));
            this.arrays.normal.push(vec3(norms[3 * j], norms[3 * j + 1], norms[3 * j + 2]));
            this.arrays.texture_coord.push(vec(unpackedTextures[2 * j], unpackedTextures[2 * j + 1]));
        }
        this.indices = unpacked.indices;
        this.ready = true;
    }
}

const shapes = {
    'otter_head' : new Shape_From_File_No_Normalize( "assets/otter-model/head.obj" ),
    'otter_torso' : new Shape_From_File_No_Normalize( "assets/otter-model/torso.obj" ),
    'otter_left_arm' : new Shape_From_File_No_Normalize( "assets/otter-model/left_arm.obj" ),
    'otter_right_arm' : new Shape_From_File_No_Normalize( "assets/otter-model/right_arm.obj" ),
    'otter_left_leg' : new Shape_From_File_No_Normalize( "assets/otter-model/left_leg.obj" ),
    'otter_right_leg' : new Shape_From_File_No_Normalize( "assets/otter-model/right_leg.obj" ),
    'otter_left_paw' : new Shape_From_File_No_Normalize( "assets/otter-model/left_paw.obj" ),
    'otter_right_paw' : new Shape_From_File_No_Normalize( "assets/otter-model/right_paw.obj" ),
    'otter_tail' : new Shape_From_File_No_Normalize( "assets/otter-model/tail.obj" )
}

class Node {
    constructor(name, shape, transform_matrix) {
        this.name = name;
        this.shape = shape;
        this.transform_matrix = transform_matrix;
        this.end_effector_index = -1;
        this.children_arcs = [];
    }
}

class Arc {
    constructor(name, parent_node, child_node, location_matrix) {
        this.name = name;
        this.parent_node = parent_node;
        this.child_node = child_node;
        this.location_matrix = location_matrix;
        this.articulation_matrix = Mat4.identity();
        this.dof = {
            Rx: false,
            Ry: false,
            Rz: false,
            // translation DOF only on root
            Tx: false,
            Ty: false,
            Tz: false,
        }
    }

    set_dof(Tx, Ty, Tz, Rx, Ry, Rz) {
        this.dof.Rx = Rx;
        this.dof.Tx = Tx;
        this.dof.Ty = Ty;
        this.dof.Tz = Tz;
        this.dof.Ry = Ry;
        this.dof.Rz = Rz;
    }

    // theta is 6x1 vector -> truncated to only contain relevant DOF
    update_articulation_matrix(theta) {
        this.articulation_matrix = Mat4.identity();
        let i = 0;
        if (this.dof.Tx) {
            this.articulation_matrix.post_multiply(Mat4.translation(theta[i], 0, 0));
            i++;
        }
        if (this.dof.Ty) {
            this.articulation_matrix.post_multiply(Mat4.translation(0, theta[i], 0));
            i++;
        }
        if (this.dof.Tz) {
            this.articulation_matrix.post_multiply(Mat4.translation(0, 0, theta[i]));
            i++;
        }
        if (this.dof.Rx) {
            this.articulation_matrix.post_multiply(Mat4.rotation(theta[i], 1, 0, 0));
            i++;
        }
        if (this.dof.Ry) {
            this.articulation_matrix.post_multiply(Mat4.rotation(theta[i], 0, 1, 0));
            i++;
        }
        if (this.dof.Rz) {
            this.articulation_matrix.post_multiply(Mat4.rotation(theta[i], 0, 0, 1));
            i++;
        }
    }
}

class End_Effector{
    constructor(name, parent, offset){
        this.name = name;
        this.parent = parent;
        this.offset = offset;
        this.global_position = null;
    }
}

export const Otter_Model =
class Otter_Model {
    constructor() {
        // Otter model hierarchy setup
        // Model extracted from: https://sketchfab.com/3d-models/sea-otter-underwater-scene-5904db55f9ee47fc8ef9c3548d3e4976
        // Each object origin is at the center of the model, so we need an additional transform to bring node back to the parent arc

        // torso doesn't need additional transform
        this.torso_node = new Node("torso", shapes.otter_torso, Mat4.identity());

        const root_location = Mat4.translation(0, 0, 0);
        this.root = new Arc("root", null, this.torso_node, root_location);

        const left_arm_offset = Mat4.translation(-0.39, -1.8, 0);
        this.left_arm = new Node("left_arm", shapes.otter_left_arm, left_arm_offset);
        const left_shoulder_location = Mat4.translation(0.39, 1.8, 0);
        this.left_shoulder = new Arc("left_shoulder", this.torso_node, this.left_arm, left_shoulder_location);
        this.torso_node.children_arcs.push(this.left_shoulder);

        const right_arm_offset = Mat4.translation(0.39, -1.8, 0);
        this.right_arm = new Node("right_arm", shapes.otter_right_arm, right_arm_offset);
        const right_shoulder_location = Mat4.translation(-0.39, 1.8, 0);
        this.right_shoulder = new Arc("right_shoulder", this.torso_node, this.right_arm, right_shoulder_location);
        this.torso_node.children_arcs.push(this.right_shoulder);

        this.left_leg = new Node("left_leg", shapes.otter_left_leg, Mat4.translation(0, 0, 0));
        const left_hip_location = Mat4.translation(0, 0, 0);
        this.left_hip = new Arc("left_hip", this.torso_node, this.left_leg, left_hip_location);
        this.torso_node.children_arcs.push(this.left_hip);

        this.right_leg = new Node("right_leg", shapes.otter_right_leg, Mat4.translation(0, 0, 0));
        const right_hip_location = Mat4.translation(0, 0, 0);
        this.right_hip = new Arc("right_hip", this.torso_node, this.right_leg, right_hip_location);
        this.torso_node.children_arcs.push(this.right_hip);

        this.left_paw = new Node("left_paw", shapes.otter_left_paw, Mat4.translation(0, 0, 0));
        const left_ankle_location = Mat4.translation(0, 0, 0);
        this.left_ankle = new Arc("left_ankle", this.left_leg, this.left_paw, left_ankle_location);
        this.left_leg.children_arcs.push(this.left_ankle);

        this.right_paw = new Node("right_paw", shapes.otter_right_paw, Mat4.translation(0, 0, 0));
        const right_ankle_location = Mat4.translation(0, 0, 0);
        this.right_ankle = new Arc("right_ankle", this.right_leg, this.right_paw, right_ankle_location);
        this.right_leg.children_arcs.push(this.right_ankle);
        
        this.tail = new Node("tail", shapes.otter_tail, Mat4.translation(0, 0, 0.25));
        const tail_location = Mat4.translation(0, 0, -0.25);
        this.tail_arc = new Arc("tail_arc", this.torso_node, this.tail, tail_location);
        this.torso_node.children_arcs.push(this.tail_arc);

        this.head = new Node("head", shapes.otter_head, Mat4.translation(0, -2.0, 0));
        const neck_location = Mat4.translation(0, 2.0, 0);
        this.neck = new Arc("neck", this.torso_node, this.head, neck_location);
        this.torso_node.children_arcs.push(this.neck);

        // -- End effector setup --
        
        this.end_effectors = [];

        // make offset at the end of the arm (where paw is)
        
        const right_end_effector = new End_Effector("end_effector", this.right_arm, vec4(-1.22, 1.725, 0, 1));
        this.right_arm.end_effector_index = RIGHT_ARM;
        this.end_effectors.push(right_end_effector);

        const left_end_effector = new End_Effector("end_effector", this.left_arm, vec4(1.22, 1.725, 0, 1));
        this.left_arm.end_effector_index = LEFT_ARM;
        this.end_effectors.push(left_end_effector);

        // -- DOF setup --

        this.root.set_dof(true, true, true, true, true, true);
        this.left_shoulder.set_dof(false, false, false, true, true, true);
        this.right_shoulder.set_dof(false, false, false, true, true, true);
        this.left_hip.set_dof(false, false, false, true, true, true);
        this.right_hip.set_dof(false, false, false, true, true, true);
        this.left_ankle.set_dof(false, false, false, true, false, false);
        this.right_ankle.set_dof(false, false, false, true, false, false);
        this.tail_arc.set_dof(false, false, false, true, true, true);
        this.neck.set_dof(false, false, false, true, true, true);

        this.theta = new Array(26).fill(0);
        this._apply_joint_angles();
    }

    iterative_inverse_kinematics(pg, end_effector_index) {
        // console.log("Starting IK with pg: ", pg);
        // console.log("Starting IK for pg and end effector index: ", pg, end_effector_index);
        const epsilon = 0.15;
        const p_0 = this._get_end_effector_position(end_effector_index);
        let p = p_0.copy();
        const alpha = 0.1; // factor for dx
        let error_vec = pg.minus(p);
        // console.log("Initial error vector: ", error_vec);
        this._apply_joint_angles();

        while(error_vec.norm() > epsilon) {
            const dx = error_vec.times(alpha);
            const J = this._compute_jacobian(end_effector_index);
            const dtheta = this._compute_d_theta(J, dx);
            for (let i = 0; i < IK_DOF_INDICES.length; i++) {
                this.theta[IK_DOF_INDICES[i]] += dtheta[i][0];
            }
            // TODO: FIX CLAMP JOINT ANGLES
            // this._clamp_joint_angles();
            this._apply_joint_angles();
            p = this._get_end_effector_position(end_effector_index);
            error_vec = pg.minus(p);
            // console.log("Current end effector position: ", p);
            // console.log("Current error vector: ", error_vec);
        }
    }

    _clamp_joint_angles() {
        // (root arc Tx, Ty, Tz) clamp to prevent excessive body translation
        if (this.theta[0] < -0.1){
            this.theta[0] = -0.1;
        }
        else if (this.theta[0] > 0.1){
            this.theta[0] = 0.1;
        }
        if(this.theta[1] < -0.1){
            this.theta[1] = -0.1;
        }
        else if (this.theta[1] > 0.1){
            this.theta[1] = 0.1;
        }
        if (this.theta[2] < -0.1){
            this.theta[2] = -0.1;
        }
        else if (this.theta[2] > 0.1){
            this.theta[2] = 0.1;
        }
        
        // ROOT Rx: [-pi/2, pi/2]
        this.theta[3] = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, this.theta[3]));
        // ROOT Ry: [-pi/2, pi/2]
        this.theta[4] = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, this.theta[4]));
        // ROOT Rz: [-pi, pi]
        if (this.theta[5] > Math.PI) {
            this.theta[5] = ((this.theta[5] + Math.PI) % (2 * Math.PI)) - Math.PI;
        } else if (this.theta[5] < -Math.PI) {
            this.theta[5] = ((this.theta[5] - Math.PI) % (2 * Math.PI)) + Math.PI;
        }

        // (shoulder arc Rx, Ry, Rz) clamp to make internal rotation less extreme

        // shoulders and hips Rx: [-pi/2, pi/2]
        for (let i = 6; i < 12; i++) {
            this.theta[i] = Math.max(-Math.PI / 3, Math.min(Math.PI / 2, this.theta[i]));
        }
        
        // ankles Rx: [-pi/4, pi/4]
        this.theta[18] = Math.max(-Math.PI / 4, Math.min(Math.PI / 4, this.theta[18]));
        this.theta[19] = Math.max(-Math.PI / 4, Math.min(Math.PI / 4, this.theta[19]));

        // tail Rx, Ry, Rz: [-pi/4, pi/4]
        for (let i = 20; i < 23; i++) {
            this.theta[i] = Math.max(-Math.PI / 4, Math.min(Math.PI / 4, this.theta[i]));
        }

        // neck Rx, Ry, Rz: [-pi/4, pi/4]
        for (let i = 23; i < 26; i++) {
            this.theta[i] = Math.max(-Math.PI / 4, Math.min(Math.PI / 4, this.theta[i]));
        }
    }
    
    _apply_joint_angles() {
        this.root.update_articulation_matrix(this.theta.slice(0, 6));
        this.left_shoulder.update_articulation_matrix(this.theta.slice(6, 9));
        this.right_shoulder.update_articulation_matrix(this.theta.slice(9, 12));
        this.left_hip.update_articulation_matrix(this.theta.slice(12, 15));
        this.right_hip.update_articulation_matrix(this.theta.slice(15, 18));
        this.left_ankle.update_articulation_matrix(this.theta.slice(18, 19));
        this.right_ankle.update_articulation_matrix(this.theta.slice(19, 20));
        this.tail_arc.update_articulation_matrix(this.theta.slice(20, 23));
        this.neck.update_articulation_matrix(this.theta.slice(23, 26));
    }
    
    _get_end_effector_position(end_effector_index) {
        this.matrix_stack = [];
        this._rec_update(this.root, Mat4.identity());
        // console.log("Global position of end effector with index ", end_effector_index);
        const v = this.end_effectors[end_effector_index].global_position;
        return vec3(v[0], v[1], v[2]);
    }

    _rec_update(arc, matrix){
        if (arc !== null) {
            const L = arc.location_matrix;
            const A = arc.articulation_matrix;
            matrix.post_multiply(L.times(A));
            this.matrix_stack.push(matrix.copy());

            const node = arc.child_node;
            const T = node.transform_matrix;
            matrix.post_multiply(T);
            
            if (node.end_effector_index !== -1) {
                // console.log("Updating end effector global position for node: ", node.name, " with index: ", node.end_effector_index);
                // console.log("Current matrix: ", matrix);
                this.end_effectors[node.end_effector_index].global_position = matrix.times(this.end_effectors[node.end_effector_index].offset);
                // console.log("New global position: ", this.end_effectors[node.end_effector_index].global_position);
            }

            matrix = this.matrix_stack.pop();
            for (const next_arc of node.children_arcs) {
                this.matrix_stack.push(matrix.copy());
                this._rec_update(next_arc, matrix);
                matrix = this.matrix_stack.pop();
            }
        }
    }

    // from wikipedia (approximation of jacobian matrix): https://en.wikipedia.org/wiki/Inverse_kinematics#The_Jacobian_inverse_technique
    // partial(p_i)/partial(x_k) ~ (p_i(x_{0,k} + h) - p_i(x_{0,k}))/h, where x is equivalent to model's theta vector
    _compute_jacobian(end_effector_index) {
        let J = new Array(3);
        for(let i = 0; i < 3; i++) {
            J[i] = new Array(IK_DOF_INDICES.length);
        }

        const p_at_x0 = this._get_end_effector_position(end_effector_index);
        const h = 0.01;

        for(let i = 0; i < IK_DOF_INDICES.length; i++) {
            const theta_index = IK_DOF_INDICES[i];
            // compute p_i(x_{0,k} + h) using FK
            this.theta[theta_index] += h;
            this._apply_joint_angles();
            const p_at_x0_plus_h = this._get_end_effector_position(end_effector_index);
            
            for(let k = 0; k < 3; k++) {
                J[k][i] = (p_at_x0_plus_h[k] - p_at_x0[k]) / h; // apply approximation
            }
            this.theta[theta_index] -= h; // reset theta
        }
        return J;
    }

    _compute_d_theta(J, dx) {
        // J^T * dx = J^T * J * dtheta
        // convert vector dx to 3x1 matrix for mathjs
        const dx_matrix = mathjs.matrix([[dx[0]], [dx[1]], [dx[2]]]);
        const JT = mathjs.transpose(J);
        const A = mathjs.multiply(JT, J);

        for (let i = 0; i < IK_DOF_INDICES.length; i++) {
            A[i][i] += 1;
        }

        const b = mathjs.multiply(JT, dx_matrix);
        const dtheta = mathjs.lusolve(A, b);
        //console.log("dtheta: ", dtheta);
        return dtheta;
    }

    // draw(webgl_manager, uniforms, material) {
    //     this.matrix_stack = [];
    //     this._rec_draw(this.root, Mat4.identity(), webgl_manager, uniforms, material);
    // }

    draw(webgl_manager, uniforms, material, base_transform = Mat4.identity()) {
        this.matrix_stack = [];
        this._rec_draw(this.root, base_transform, webgl_manager, uniforms, material);
    }

    set_theta(theta){
        this.theta = theta;
        this._apply_joint_angles();
    }

    get_theta(){
        return this.theta;
    }

    _rec_draw(arc, matrix, webgl_manager, uniforms, material) {
        if (arc !== null) {
            const L = arc.location_matrix;
            const A = arc.articulation_matrix;
            matrix.post_multiply(L.times(A));
            this.matrix_stack.push(matrix.copy());

            const node = arc.child_node;
            const T = node.transform_matrix;
            matrix.post_multiply(T);
            node.shape.draw(webgl_manager, uniforms, matrix, material);

            matrix = this.matrix_stack.pop();
            for (const next_arc of node.children_arcs) {
                this.matrix_stack.push(matrix.copy());
                this._rec_draw(next_arc, matrix, webgl_manager, uniforms, material);
                matrix = this.matrix_stack.pop();
            }
        }
    }

    debug(arc=null) {
        if (arc === null)
            arc = this.root;

        if (arc !== this.root) {
            arc.articulation_matrix = arc.articulation_matrix.times(Mat4.rotation(0.02, 0, 0, 1));
        }

        const node = arc.child_node;
        for (const next_arc of node.children_arcs) {
            this.debug(next_arc);
        }
    }
}