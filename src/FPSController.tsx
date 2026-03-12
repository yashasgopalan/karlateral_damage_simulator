import { useEffect, useRef } from "react";
import { useThree, useFrame } from "@react-three/fiber";
import * as THREE from "three";

interface FPSControllerProps {
  speed?: number;        // m/s walk speed
  sprintSpeed?: number;  // m/s sprint speed (Shift held)
  sensitivity?: number;  // mouse look sensitivity
}

export function FPSController({
  speed = 8,
  sprintSpeed = 20,
  sensitivity = 0.0015,
}: FPSControllerProps) {
  const { camera, gl } = useThree();

  const keys   = useRef<Set<string>>(new Set());
  const euler  = useRef(new THREE.Euler(0, 0, 0, "YXZ"));
  const locked = useRef(false);

  // ── Init camera position + orientation ──────────────────────────────────
  useEffect(() => {
    camera.position.set(0, 1.7, 5); // eye height ~1.7 m
    camera.rotation.order = "YXZ";
  }, [camera]);

  // ── Pointer lock ────────────────────────────────────────────────────────
  useEffect(() => {
    const canvas = gl.domElement;

    const onLock = () => { locked.current = true; };
    const onUnlock = () => { locked.current = false; };

    document.addEventListener("pointerlockchange", () => {
      locked.current = document.pointerLockElement === canvas;
    });

    canvas.addEventListener("click", () => {
      if (!locked.current) canvas.requestPointerLock();
    });

    return () => {
      document.exitPointerLock();
    };
  }, [gl]);

  // ── Mouse look ──────────────────────────────────────────────────────────
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!locked.current) return;
      euler.current.setFromQuaternion(camera.quaternion);
      euler.current.y -= e.movementX * sensitivity;
      euler.current.x -= e.movementY * sensitivity;
      euler.current.x  = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, euler.current.x));
      camera.quaternion.setFromEuler(euler.current);
    };
    document.addEventListener("mousemove", onMove);
    return () => document.removeEventListener("mousemove", onMove);
  }, [camera, sensitivity]);

  // ── Keyboard ────────────────────────────────────────────────────────────
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { keys.current.add(e.code); };
    const up = (e: KeyboardEvent) => { keys.current.delete(e.code); };
    window.addEventListener("keydown", dn);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", dn);
      window.removeEventListener("keyup", up);
    };
  }, []);

  // ── Move ────────────────────────────────────────────────────────────────
  const dir    = useRef(new THREE.Vector3());
  const front  = useRef(new THREE.Vector3());
  const right  = useRef(new THREE.Vector3());
  const up_vec = useRef(new THREE.Vector3(0, 1, 0));

  useFrame((_, delta) => {
    if (!locked.current) return;
    const k = keys.current;
    const sprint = k.has("ShiftLeft") || k.has("ShiftRight");
    const v = sprint ? sprintSpeed : speed;

    // Compute camera forward/right projected onto XZ plane
    camera.getWorldDirection(front.current);
    front.current.y = 0;
    front.current.normalize();
    right.current.crossVectors(front.current, up_vec.current).normalize();

    dir.current.set(0, 0, 0);
    if (k.has("KeyW") || k.has("ArrowUp"))    dir.current.addScaledVector(front.current,  1);
    if (k.has("KeyS") || k.has("ArrowDown"))  dir.current.addScaledVector(front.current, -1);
    if (k.has("KeyA") || k.has("ArrowLeft"))  dir.current.addScaledVector(right.current, -1);
    if (k.has("KeyD") || k.has("ArrowRight")) dir.current.addScaledVector(right.current,  1);
    if (k.has("Space"))  dir.current.y += 1;
    if (k.has("KeyQ") || k.has("ControlLeft")) dir.current.y -= 1;

    if (dir.current.lengthSq() > 0) {
      dir.current.normalize().multiplyScalar(v * delta);
      camera.position.add(dir.current);
    }

    // Floor clamp – don't go below ground
    if (camera.position.y < 1.2) camera.position.y = 1.2;
  });

  return null;
}
