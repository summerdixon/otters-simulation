import {tiny} from '../tiny-graphics.js';
import {defs as shapes} from './common-shapes.js';
import {defs as shaders} from './common-shaders.js';
import {defs as components} from './common-components.js';

const defs = { ...shapes, ...shaders, ...components };

export {tiny, defs};

const Entity = defs.Entity =
  class Entity {
    constructor(shape, transforms, material) {
      this.dirty = true
      this.shape = shape;
      this.global_transform = Mat4.identity();
      this.transforms = transforms;
      this.material = material;
    }
    set_shape(shape) {
      this.shape = shape;
      this.dirty = true;
    }
    set_transforms(transforms) {
      this.transforms = transforms;
      this.dirty = true;
    }
    apply_transform(model_transform) {
      this.global_transform = model_transform;
    }
    set_material(material) {
      this.material = material;
    }
  };

  const Renderer = defs.Renderer =
  class Renderer {
    constructor() {
      this.entities = []
      this.lights = []
    }
    submit (object) {
      if (object instanceof Entity)
        this.entities.push(object);
    }
    shadow_map_pass (caller, lights) {
      for (let light of lights) {
        if (light.is_point_light)
        {
          for (let i = 0; i < 6; i++) {
            light.activate(caller.context, i);
            this.flush(caller, [], false, light.shadow_map_shader);
            light.deactivate(caller, i);
          }
        }
        else {
          light.activate(caller.context);
          this.flush(caller, [], false, light.shadow_map_shader);
          light.deactivate(caller);
        }
      }
    }

    //$$$$$$$$$$$$$$$$$$$$$$$$$$ PASS THE LIGHTS TO THE SHADER SO IT CAN BIND THEM
    flush (caller, lights = [], clear_entities = true, alternative_shader = undefined) {

      const shadow_pass_material = alternative_shader ?
                      new Material("shadow_pass_material", alternative_shader) :
                      undefined;

      for(let entity of this.entities){
        if( entity.transforms instanceof tiny.Matrix ) {
          if (entity.dirty && entity.shape.ready) {
            entity.shape.vertices = [{matrix: entity.transforms}];
            //Ideally use a shader with just a uniform matrix where you pass global.times(model)?
            entity.shape.fill_buffer(["matrix"], undefined, 1);
            entity.dirty = false;
          }
          entity.shape.draw(caller, {lights}, entity.global_transform, shadow_pass_material || entity.material, undefined, 1);
        }
        else {
          if (entity.dirty && entity.shape.ready) {
            entity.shape.vertices = Array(entity.transforms.length).fill(0).map( (x,i) => ({matrix: entity.transforms[i]}));
            entity.shape.fill_buffer(["matrix"], undefined, 1);
            entity.dirty = false;
          }
          entity.shape.draw(caller, {lights}, entity.global_transform, shadow_pass_material || entity.material, undefined, entity.transforms.length);
        }
      }

      if (clear_entities)
        this.entities = []
    }
  };
