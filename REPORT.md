Members: Summer Dixon (006214660), Erica Huang (306212990), Christofer Sanrow (806258589), Layah Vigneaud (305873284)

# Summary of Project:

We created a short animation of otters at sea, including animation concepts such as fluid wave motion, interaction between animal models, and rigid object breaking. The animation begins with two otters at sea, who both reach for a shell and use inverse kinematics to break them against a rock on their chests. This is inspired by sea otters’ feeding behavior. The shell breaking effect is accomplished using particle simulation, using an explosion effect to animate the breaking of the shell. As the sun sets, the scene switches to the otters drifting at sea, holding hands to avoid drifting away from each other. The otters’ movement paths are determined through hermite splines, while fluid dynamics and buoyancy are used to simulate the movement of waves in the ocean and the floating motion of the otters. Springs are used to simulate the structure and movement of seaweed in the ocean. The scene fades to black as the otters drift off towards the setting sun.

## Expected behavior of animation/simulation:

- Two otters are at sea
- Both otters reach for a shell and start breaking them on their chests (moving their arms up and down to make the shell hit a rock)
- After a few cycles, the shell cracks and an explosion effect is triggered
- Eventually, the time passes to nighttime and the otters grab each others’ hands
- Otters drift off in the ocean
- Scene fades to black

## Individual Contributions:

- Layah: Waves and water through fluid simulation and sine waves, otters holding hands, and buoyancy.
- Summer: Scene development, kelp spring mass system, and shell particle animation.
- Chris: Implemented otter node-arc hierarchy and inverse kinematics for otter paws, otter model shape, otter breaking shell, otter eating, state machine for times of day in the scene.
- Erica: Refine otter model joints, spline creation for character animation and positioning, scene transitions between day and night.

## Algorithms & Implementation Details:

- Inverse Kinematics (otter motion):
  - Used to allow the otters to move their limbs to a desired target (i.e. to make them hold paws)
  - Inverse kinematics is used to control the motion of the otters’ limbs when interacting with objects. Instead of manually specifying every joint rotation, the system computes the necessary joint angles so that the otter’s paw reaches a desired target position. This allows the otters to naturally move their arms toward shells and toward each other when holding hands.
  - This technique makes the motion more flexible and easier to control, especially when animating interactions with dynamic objects.
- Hermite spline (otter paths):
  - Used to trace the motion of otters
  - The drifting movement of the otters across the water is defined using Hermite splines, which allow smooth interpolation between positions while also controlling the velocity at each point.
  - Hermite splines are useful because they allow us to specify:
    - start and end positions
    - directional tangents
- Particle simulation (shell explosion):
  - Used when an otter cracks open a shell.
  - In shell.js (sandbox environment), I used a shell model from Sketchfab and defined custom classes for Shell_Particle and Shell_Shard.
  - Each particle has properties for angles, speed, color, lifetime, and scale so that the shell breaking looks irregular.
- Mass-spring damper system (kelp):
  - Used to simulate the structure / movement of kelp floating in the ocean.
  - In the ocean-kelp.js sandbox environment, I incorporated buttons to spawn kelp models (from Sketchfab) that behave like mass-spring-damper systems.
  - When a kelp model is spawned, it has a random position, scale, and rotation applied to it.
  - In the render function, the forces are applied to the kelp as the sum of the external wave force and the kelp’s sway and velocity forces.
  - Lastly, a stretch coefficient is applied to the kelp along its axis, which specifies the “stretchiness” of the spring.
- Fluid simulation and buoyancy (ocean waves and floating objects):
  - Used to simulate the wave motion of the ocean
  - The ocean surface is simulated using a Gerstner wave model, implemented both in the vertex shader and in a helper function used for buoyancy calculations. Rather than performing a full fluid simulation, I approximate ocean motion using several superimposed sinusoidal waves moving in different directions.
  - Each wave is defined by several parameters:
    - Amplitude - controls the height of the wave
    - Frequency - determines the wavelength
    - Speed - controls how fast the wave travels
    - Steepness - determines how sharp the wave crests appear
    - Direction - the direction the wave propagates across the surface
  - The otters’ positions are adjusted based on the height of the waves beneath them.
  - Buoyancy forces ensure that the otters float rather than sink into the water. Their vertical positions update dynamically based on the wave height, creating the effect that they rise and fall naturally with the motion of the ocean.
