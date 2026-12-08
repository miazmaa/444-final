import * as THREE from
'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

import { GLTFLoader } from
'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js';

import { EXRLoader } from
'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/EXRLoader.js';

// Gameplay and scenery tuning values.
const PLAYER_SPEED = 5;
const GROUND_SIZE = 100;
const PLAYER_COLLISION_SCALE = 0.5;
const OBSTACLE_COLLISION_SCALE = 0.5;
const MAX_OBSTACLE_COLLISION_SIZE = 4;

// Shared input state and the objects/actions used throughout the scene.
const keys = Object.create(null);
const movementKeys = {
    KeyW: "w",
    KeyA: "a",
    KeyS: "s",
    KeyD: "d",
    ArrowUp: "w",
    ArrowLeft: "a",
    ArrowDown: "s",
    ArrowRight: "d"
};

let scene;
let camera;
let renderer;
let underwaterMusic;
let chompSound;
let player;
let mixer;
let clownfish;
let clownfishMixer;
let swimAction;
let isSwimming = false;
const playerBox = new THREE.Box3();
const obstacleBox = new THREE.Box3();
const collisionObjects = [];

// Create the world scene and load the water-ripple background.
function createScene()
{
    const water = new THREE.Scene();
    const background = new THREE.TextureLoader().load(
        "2006.i309.013.water ripple sunshine effect background realistic.jpg"
    );
    water.background = background;
    return water;
}

// Create the perspective camera used to follow the player.
function createCamera()
{
    const newCamera = new THREE.PerspectiveCamera(
        75,
        window.innerWidth / window.innerHeight,
        0.1,
        1000
    );

    newCamera.position.set(0, 5, 10);
    newCamera.lookAt(0, 0, 0);
    return newCamera;
}

// Create and attach the WebGL canvas, making it focusable for keyboard input.
function createRenderer()
{
    const newRenderer = new THREE.WebGLRenderer();
    newRenderer.setSize(window.innerWidth, window.innerHeight);
    newRenderer.domElement.tabIndex = 0;
    newRenderer.domElement.addEventListener(
        "pointerdown",
        ()=>newRenderer.domElement.focus()
    );
    document.body.appendChild(newRenderer.domElement);
    return newRenderer;
}

// Add ambient and directional light to the scene.
function addLighting()
{
    scene.add(new THREE.AmbientLight(0xffffff, 2));

    const sun = new THREE.DirectionalLight(0xffffff, 4);
    sun.position.set(0, 15, 10);
    scene.add(sun);
}

// Build the ground plane with tiled sand color, normal, and roughness maps.
function addGround()
{
    const textureLoader = new THREE.TextureLoader();
    const exrLoader = new EXRLoader();
    const loadGroundTexture = path=>
    {
        const texture = textureLoader.load(path);
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(20, 20);
        return texture;
    };
    const loadGroundExrTexture = path=>
    {
        const texture = exrLoader.load(path);
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(20, 20);
        return texture;
    };
    const colorMap = loadGroundTexture("sand_03_diff_1k.jpg");
    colorMap.colorSpace = THREE.SRGBColorSpace;

    const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE),
        new THREE.MeshStandardMaterial({
            map: colorMap,
            normalMap: loadGroundExrTexture("sand_03_nor_gl_1k.exr"),
            roughnessMap: loadGroundExrTexture("sand_03_rough_1k.exr")
        })
    );

    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);
}


// Display a short gameplay status message.
function setMessage(message)
{
    document.getElementById("message").textContent = message;
}

// Load the shark's swim animation.
function setupPlayerAnimations(animations)
{
    const swimClip = animations.find(clip=>/swim/i.test(clip.name));
    if(swimClip)
        swimAction = mixer.clipAction(swimClip);
}

// Add the shark model and initialize its animation mixer.
function onPlayerLoaded(gltf)
{
    player = gltf.scene;
    player.scale.setScalar(0.5);
    player.position.y = 2.0;
    scene.add(player);

    mixer = new THREE.AnimationMixer(player);
    setupPlayerAnimations(gltf.animations);
    setMessage("Eat the clownfish to win!");
}

// Load the shark player asset.
function loadPlayer()
{
    const loader = new GLTFLoader();
    loader.load(
        "models/Shark.glb",
        onPlayerLoaded,
        undefined,
        ()=>setMessage("The shark model could not load. Check models/Shark.glb and the browser console.")
    );
}

// Load the clownfish at a new random position each time the game starts.
function addClownfish()
{
    const loader = new GLTFLoader();

    loader.load(
        "models/clownfish.glb",
        gltf=>{
            clownfish = gltf.scene;
            const spawnRange = GROUND_SIZE / 2 - 10;
            clownfish.scale.set(0.3,0.3,0.3);
            let spawnX;
            let spawnZ;
            do
            {
                spawnX = (Math.random() * 2 - 1) * spawnRange;
                spawnZ = (Math.random() * 2 - 1) * spawnRange;
            }
            while(Math.hypot(spawnX, spawnZ) < 6);
            clownfish.position.set(spawnX, 2, spawnZ);
            clownfish.rotation.y = Math.random() * Math.PI * 2;
            scene.add(clownfish);
            addCollisionObstacle(clownfish);

            clownfishMixer = new THREE.AnimationMixer(clownfish);
            const swimClip = gltf.animations.find(clip=>/swim/i.test(clip.name));
            if(swimClip)
                clownfishMixer.clipAction(swimClip).play();
        },
        undefined,
        ()=>setMessage("The clownfish could not load. Check models/clownfish.glb and the browser console.")
    );
}

// Store a world-space bounding box for a collidable object.
function addCollisionObstacle(object)
{
    collisionObjects.push(object);
}

function getCollisionBounds(object, scale, maxSize = Infinity)
{
    const bounds = new THREE.Box3().setFromObject(object);
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3())
        .multiplyScalar(scale)
        .min(new THREE.Vector3(maxSize, maxSize, maxSize));
    return bounds.setFromCenterAndSize(center, size);
}

function addSunkenShip()
{
    const loader = new GLTFLoader();

    loader.load(
        "sunken_ship_low_poly.glb",
        gltf=>{
            const ship = gltf.scene;
            ship.scale.set(10,10,10);
            ship.position.set(-18, 8, -18);
            scene.add(ship);
            addCollisionObstacle(ship);
        },
        undefined,
        ()=>setMessage("The sunken ship could not load. Check sunken_ship_low_poly.glb and the browser console.")
    );
}

// Add repeated instances of a seabed plant or coral model.
function addSceneryModel(path, placements, scale, collidable = false)
{
    const loader = new GLTFLoader();

    loader.load(
        path,
        gltf=>{
            for(const placement of placements)
            {
                const model = gltf.scene.clone(true);
                model.scale.setScalar(scale);
                model.position.set(placement.x, 0, placement.z);

                scene.add(model);
                if(collidable)
                    addCollisionObstacle(model);
            }
        },
        undefined,
        ()=>setMessage(`${path} could not load. Check the asset and the browser console.`)
    );
}

// Decorate the seabed with coral and seaweed.
function addCoralAndSeaweed()
{
    addSceneryModel(
        "models/coral.glb",
        [
            { x: -10, z: -8, rotation: 0.4 },
            { x: 7, z: 8, rotation: 1.1 },
            { x: 18, z: -12, rotation: 2.2 },
            { x: -16, z: 14, rotation: 0.8 },
            { x: -38, z: -34, rotation: 1.7 },
            { x: -8, z: -36, rotation: 2.8 },
            { x: 27, z: -37, rotation: 0.2 },
            { x: 39, z: -13, rotation: 1.3 },
            { x: -39, z: 2, rotation: 2.5 },
            { x: -27, z: 36, rotation: 0.6 },
            { x: 5, z: 39, rotation: 1.9 },
            { x: 37, z: 34, rotation: 2.9 },
            { x: 29, z: 12, rotation: 0.9 },
            { x: -2, z: 22, rotation: 1.5 }
        ],
        0.2,
        true
    );

    addSceneryModel(
        "models/seaweed.glb",
        [
            { x: -22, z: 4, rotation: 0.2 },
            { x: -22, z: -8, rotation: 1.4 },
            { x: 14, z: 17, rotation: 0.7 },
            { x: 20, z: 6, rotation: 2.1 },
            { x: -34, z: -6, rotation: 1.8 },
            { x: 4, z: -14, rotation: 0.5 },
            { x: -32, z: -18, rotation: 2.4 },
            { x: -16, z: -32, rotation: 1.1 },
            { x: 13, z: -32, rotation: 2.7 },
            { x: 38, z: -24, rotation: 0.4 },
            { x: 34, z: -4, rotation: 1.6 },
            { x: 16, z: 26, rotation: 2.2 },
            { x: -8, z: 30, rotation: 0.9 },
            { x: -38, z: 22, rotation: 1.9 },
            { x: -34, z: 8, rotation: 0.3 },
            { x: -10, z: 2, rotation: 1.2 },
            { x: 38, z: 22, rotation: 2.6 }
        ],
        4,
        true
    );
}

// Convert keyboard codes and letter keys into common control names.
function getInputKey(event)
{
    return movementKeys[event.code] || event.key.toLowerCase();
}

// Track the movement keys currently held by the player.
function onKeyDown(event)
{
    const key = getInputKey(event);

    if(["w", "a", "s", "d"].includes(key))
        event.preventDefault();

    keys[key] = true;
}

// Clear the released key from movement state.
function onKeyUp(event)
{
    keys[getInputKey(event)] = false;
}

// Reset all held input, such as when a modal action starts.
function clearPressedKeys()
{
    for(const key of Object.keys(keys))
        keys[key] = false;
}

// Register the movement and window-focus keyboard handlers.
function setupKeyboardControls()
{
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", clearPressedKeys);
}

// Return normalized movement intent based on the currently held keys.
function getMovement()
{
    const x = (keys.d ? 1 : 0) - (keys.a ? 1 : 0);
    const z = (keys.s ? 1 : 0) - (keys.w ? 1 : 0);
    const length = Math.hypot(x, z);

    return { x, z, length, moving: length > 0 };
}

// Check the player's current bounds against the obstacle bounds.
function collidesWithObstacle()
{
    playerBox.copy(getCollisionBounds(player, PLAYER_COLLISION_SCALE));
    eatClownfish();
    return collisionObjects.some(object=>{
        if(object === clownfish)
            return false;

        obstacleBox.copy(getCollisionBounds(
            object,
            OBSTACLE_COLLISION_SCALE,
            MAX_OBSTACLE_COLLISION_SIZE
        ));
        return playerBox.min.x <= obstacleBox.max.x &&
            playerBox.max.x >= obstacleBox.min.x &&
            playerBox.min.z <= obstacleBox.max.z &&
            playerBox.max.z >= obstacleBox.min.z;
    });
}

// Play the swim animation while the shark is moving.
function updateMovementAnimation(moving)
{
    if(moving && swimAction && !isSwimming)
    {
        swimAction.reset().fadeIn(0.15).play();
        isSwimming = true;
    }
    else if(!moving && isSwimming)
    {
        swimAction.fadeOut(0.15);
        isSwimming = false;
    }
}

// Apply player movement.
function updatePlayerPosition(delta, movement)
{
    if(!movement.moving)
        return;

    const proposedPosition = {
        x: player.position.x + movement.x / movement.length * PLAYER_SPEED * delta,
        z: player.position.z + movement.z / movement.length * PLAYER_SPEED * delta
    };

    if(proposedPosition.x > GROUND_SIZE / 2)
        proposedPosition.x = GROUND_SIZE / 2;
    else if(proposedPosition.x < -GROUND_SIZE / 2)
        proposedPosition.x = -GROUND_SIZE / 2;

    if(proposedPosition.z > GROUND_SIZE / 2)
        proposedPosition.z = GROUND_SIZE / 2;
    else if(proposedPosition.z < -GROUND_SIZE / 2)
        proposedPosition.z = -GROUND_SIZE / 2;

    const previousX = player.position.x;
    player.position.x = proposedPosition.x;
    if(collidesWithObstacle())
        player.position.x = previousX;

    const previousZ = player.position.z;
    player.position.z = proposedPosition.z;
    if(collidesWithObstacle())
        player.position.z = previousZ;

    player.rotation.y = Math.atan2(movement.x, movement.z);
}

// Keep the camera centered over the player's current position.
function updateCamera()
{
    camera.position.x = player.position.x;
    camera.position.z = player.position.z + 10;
    camera.lookAt(player.position);
}

function setupAudio()
{
    const listener = new THREE.AudioListener();
    camera.add(listener);
    underwaterMusic = new THREE.Audio(listener);
    new THREE.AudioLoader().load("leberch-underwater-590441.mp3", buffer=>
    {
        underwaterMusic.setBuffer(buffer);
        underwaterMusic.setLoop(true);
        underwaterMusic.setVolume(0.5);
        underwaterMusic.play();
    });
    chompSound = new THREE.Audio(listener);
    new THREE.AudioLoader().load("chomp.mp3", buffer=>
    {
        chompSound.setBuffer(buffer);
        chompSound.setVolume(0.8);
    });
    underwaterMusic.setLoop(true);
}
// Update player position and movement animation for this frame.
function updatePlayer(delta)
{
    if(!player)
        return;

    const movement = getMovement();
    updatePlayerPosition(delta, movement);
    eatClownfish();
    updateMovementAnimation(movement.moving);
}

function eatClownfish()
{
    if(!clownfish)
        return;

    const distance = Math.hypot(
        player.position.x - clownfish.position.x,
        player.position.z - clownfish.position.z
    );
    if(distance > 3)
        return;

    if(chompSound?.buffer)
        chompSound.play();
    scene.remove(clownfish);
    const collisionIndex = collisionObjects.indexOf(clownfish);
    if(collisionIndex !== -1)
        collisionObjects.splice(collisionIndex, 1);
    clownfishMixer.stopAllAction();
    clownfishMixer.uncacheRoot(clownfish);
    clownfish = null;
    clownfishMixer = null;
}

// Run all per-frame updates, then render the current scene.
function animate()
{
    requestAnimationFrame(animate);

    const delta = clock.getDelta();
    updatePlayer(delta);

    if(mixer)
        mixer.update(delta);
    if(clownfishMixer)
        clownfishMixer.update(delta);

    if(player)
        updateCamera();

    renderer.render(scene, camera);
}

// Keep the camera projection and renderer in sync with viewport size.
function handleResize()
{
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

// Create the scene, load game assets, and start the render loop.
function initialize()
{
    scene = createScene();
    camera = createCamera();
    renderer = createRenderer();

    addLighting();
    addGround();
    addSunkenShip();
    addCoralAndSeaweed();
    addClownfish();
    setupKeyboardControls();
    loadPlayer();
    setupAudio();
    const rockLoader = new GLTFLoader();
    rockLoader.load(
        "crystal_stone_rock.glb",
        gltf=>{
            const colorMap = new THREE.TextureLoader().load(
                "rocks_ground_04_diff_1k.jpg"
            );
            const exrLoader = new EXRLoader();
            const rockMaterial = new THREE.MeshStandardMaterial({
                map: colorMap,
                normalMap: exrLoader.load("rocks_ground_04_nor_gl_1k.exr"),
                roughnessMap: exrLoader.load("rocks_ground_04_rough_1k.exr")
            });
            gltf.scene.traverse(object=>{
                if(object.isMesh)
                    object.material = rockMaterial;
            });

            const rockPlacements = [
                { x: -5, z: -24, scale: 1, rotation: 0 },
                { x: -24, z: -22, scale: 0.75, rotation: 0.8 },
                { x: 22, z: -26, scale: 0.85, rotation: 1.7 },
                { x: -28, z: 20, scale: 0.7, rotation: 2.4 },
                { x: 29, z: 24, scale: 0.9, rotation: 3.1 },
                { x: -10, z: 42, scale: 0.65, rotation: 4.2 }
            ];
            for(const placement of rockPlacements)
            {
                const rock = gltf.scene.clone(true);
                rock.position.set(placement.x, 0, placement.z);
                rock.scale.set(10,10,10);
                rock.rotation.y = placement.rotation;
                scene.add(rock);
                addCollisionObstacle(rock);
            }
        },
        undefined,
        ()=>setMessage("The crystal rock could not load. Check crystal_stone_rock.glb and the browser console.")
    );
    clock = new THREE.Clock();
    window.addEventListener("resize", handleResize);
    animate();
}

let clock;
initialize();