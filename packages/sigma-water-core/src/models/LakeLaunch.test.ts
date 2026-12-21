import { NullEngine, Scene, StandardMaterial, Vector3, VertexBuffer } from "@babylonjs/core";
import { createLakeLaunch } from "./LakeLaunch";

describe("createLakeLaunch", () => {
  test("builds a scene-owned runabout with the expected scale and named parts", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const model = createLakeLaunch(scene, {
      position: new Vector3(3, 0.2, -4),
      heading: 0.5,
    });

    expect(model.root.position.asArray()).toEqual([3, 0.2, -4]);
    expect(model.root.rotation.y).toBe(0.5);
    expect(model.root.metadata).toMatchObject({
      model: "lakeLaunch",
      lengthMeters: 4.1,
      bowDirection: "+z",
    });
    const names = model.root.getChildMeshes().map((mesh) => mesh.name);
    expect(names).toContain("Curved tinted windshield");
    expect(names).toContain("Aft bench cushion");
    expect(names).toContain("Three blade bronze propeller");
    expect(names).toContain("Skipper head");
    const gear = model.root.getChildMeshes().find((mesh) => mesh.name === "Balanced spade rudder");
    const bronze = gear?.material;
    expect(bronze).toBeInstanceOf(StandardMaterial);
    if (!(bronze instanceof StandardMaterial)) throw new Error("Missing bronze material");
    expect(bronze.diffuseColor.r).toBeLessThan(0.1);
    expect(bronze.specularColor.r).toBeLessThan(0.03);

    model.dispose();
    scene.dispose();
    engine.dispose();
  });

  test("supports omitting the skipper and animates the propeller and rudder", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const model = createLakeLaunch(scene, { showSkipper: false });

    const straightRudder = model.root.getChildMeshes().find((mesh) => mesh.name === "Balanced spade rudder");
    const size = straightRudder?.getBoundingInfo().boundingBox.extendSize;
    expect(straightRudder?.rotation.y).toBe(0);
    expect(size!.z).toBeGreaterThan(size!.x);
    model.animate(2, 0.5, 2);
    const meshes = model.root.getChildMeshes();
    const propeller = meshes.find(
      (mesh) => mesh.name === "Three blade bronze propeller",
    );
    const rudder = meshes.find((mesh) => mesh.name === "Balanced spade rudder");
    expect(propeller?.rotation.z).toBeCloseTo(2 * (3 + 1.86 * 2));
    expect(rudder?.rotation.y).toBeCloseTo(0.79 * 0.5);
    expect(meshes.some((mesh) => mesh.name === "Skipper head")).toBe(false);

    model.dispose();
    scene.dispose();
    engine.dispose();
  });

  test("orients both sides of the hull and deck outward without collapsed hull bands", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const model = createLakeLaunch(scene);
    const meshes = model.root.getChildMeshes();

    for (const side of [-1, 1]) {
      const hull = meshes.find((mesh) => mesh.name === `Hull band ${side} 5`);
      const deck = meshes.find((mesh) => mesh.name === `Cedar deck ${side} 0.618`);
      expect(hull).toBeDefined();
      expect(deck).toBeDefined();
      const hullNormals = hull!.getVerticesData(VertexBuffer.NormalKind)!;
      const deckNormals = deck!.getVerticesData(VertexBuffer.NormalKind)!;
      const hullNormalX = hullNormals.filter((_, i) => i % 3 === 0);
      const deckNormalY = deckNormals.filter((_, i) => i % 3 === 1);
      expect(side * hullNormalX.reduce((sum, value) => sum + value, 0)).toBeGreaterThan(0);
      expect(deckNormalY.reduce((sum, value) => sum + value, 0)).toBeGreaterThan(0);
      expect(hull!.getTotalVertices()).toBe(5 * 77);
      expect(hullNormals.filter((value) => Math.abs(value) > 0.001).length).toBeGreaterThan(5 * 77);

      for (const name of [`Stern keel ${side}`, `Stern band ${side} 5`]) {
        const stern = meshes.find((mesh) => mesh.name === name);
        expect(stern).toBeDefined();
        const normals = stern!.getVerticesData(VertexBuffer.NormalKind)!;
        const normalZ = normals.filter((_, i) => i % 3 === 2);
        expect(normalZ.reduce((sum, value) => sum + value, 0)).toBeLessThan(0);
      }
    }

    model.dispose();
    scene.dispose();
    engine.dispose();
  });
});
