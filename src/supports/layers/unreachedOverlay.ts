/**
 * Low slopes of a model standing on the plate that no support can reach (geo core `onPlate.unreached`,
 * lift 0), drawn see-through in orange over the model. Lives and moves with the object's supports.
 */
import type { SupportAnchor } from '../BabylonViewportPort';
import { meshFromEngine, type Vec3 } from '../frame';
import { overlayMaterial } from './materials';
import { tagSupportLayer } from './supportLayerTag.js';

/* eslint-disable @typescript-eslint/no-explicit-any -- Babylon is the untyped window global here */

export class UnreachedOverlay {
  readonly mesh: any;

  /** `triangles`: nine values a triangle, support frame (mm), as the supports' own positions. */
  constructor(B: any, scene: any, root: any, objectId: string, triangles: Float32Array, anchor: SupportAnchor) {
    const world = Float32Array.from(triangles, (v, i) => v + anchor.center[i % 3]!);
    const data = new B.VertexData();
    data.positions = meshFromEngine({ positions: world, indices: new Uint32Array(0) }, false).positions;
    data.indices = Uint32Array.from({ length: triangles.length / 3 }, (_, i) => i);
    this.mesh = new B.Mesh(`mx-support-unreached-${objectId}`, scene);
    this.mesh.parent = root;
    data.applyToMesh(this.mesh, false);
    this.mesh.material = overlayMaterial(B, scene, 'unreached', '#e8710a', 0.75);
    tagSupportLayer(this.mesh, 'unreached', objectId);
  }

  follow(offset: Readonly<Vec3>): void {
    this.mesh.position.set(offset[0], offset[1], offset[2]);
  }

  dispose(): void {
    this.mesh.dispose(false, false);
  }
}
