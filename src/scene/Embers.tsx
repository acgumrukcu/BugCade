import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { type InstancedMesh, MeshBasicMaterial, Object3D } from 'three';

const N = 46;
const rnd = (i: number) => Math.abs(Math.sin(i * 91.7) * 43758.5) % 1;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Baskında kameranın önünden yükselen közler. */
export function Embers() {
  const mesh = useRef<InstancedMesh>(null!);
  const mat = useMemo(() => new MeshBasicMaterial({ color: '#ffb03a' }), []);
  const dummy = useMemo(() => new Object3D(), []);
  useFrame(({ clock, camera }) => {
    const t = calm ? 0 : clock.elapsedTime;
    const left = camera.position.x - 16;
    for (let i = 0; i < N; i++) {
      const y = (rnd(i) * 16 + t * (1 + rnd(i + 60) * 1.8)) % 16;
      // Kamera yürüdükçe közler dünyada sabit kalır, ekrandan çıkan öbür uçtan girer.
      const x = rnd(i + 20) * 32 + Math.sin(t + i) * 0.8;
      dummy.position.set(left + (((x - left) % 32) + 32) % 32, y - 1, -5 + rnd(i + 40) * 7);
      dummy.scale.setScalar((0.08 + rnd(i + 80) * 0.14) * (1 - y / 18));
      dummy.updateMatrix();
      mesh.current.setMatrixAt(i, dummy.matrix);
    }
    mesh.current.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[undefined, undefined, N]} material={mat} frustumCulled={false}><boxGeometry /></instancedMesh>;
}
