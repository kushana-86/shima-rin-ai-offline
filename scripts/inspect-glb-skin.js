const fs = require("fs");
const path = require("path");

function fail(message) {
  console.error(message);
  process.exit(1);
}

function parseGlb(filePath) {
  const buffer = fs.readFileSync(filePath);
  if (buffer.toString("utf8", 0, 4) !== "glTF") {
    fail("Not a GLB file.");
  }

  const version = buffer.readUInt32LE(4);
  if (version !== 2) {
    fail(`Unsupported GLB version: ${version}`);
  }

  let offset = 12;
  let json = null;
  let binaryChunk = null;

  while (offset < buffer.length) {
    const chunkLength = buffer.readUInt32LE(offset);
    const chunkType = buffer.readUInt32LE(offset + 4);
    const chunkData = buffer.slice(offset + 8, offset + 8 + chunkLength);
    offset += 8 + chunkLength;

    if (chunkType === 0x4E4F534A) {
      json = JSON.parse(chunkData.toString("utf8"));
    } else if (chunkType === 0x004E4942) {
      binaryChunk = chunkData;
    }
  }

  if (!json) {
    fail("GLB is missing JSON chunk.");
  }

  return { json, binaryChunk };
}

function getNumComponents(type) {
  switch (type) {
    case "SCALAR": return 1;
    case "VEC2": return 2;
    case "VEC3": return 3;
    case "VEC4": return 4;
    case "MAT4": return 16;
    default: throw new Error(`Unsupported accessor type: ${type}`);
  }
}

function getComponentArrayCtor(componentType) {
  switch (componentType) {
    case 5120: return Int8Array;
    case 5121: return Uint8Array;
    case 5122: return Int16Array;
    case 5123: return Uint16Array;
    case 5125: return Uint32Array;
    case 5126: return Float32Array;
    default: throw new Error(`Unsupported component type: ${componentType}`);
  }
}

function getComponentByteSize(componentType) {
  return getComponentArrayCtor(componentType).BYTES_PER_ELEMENT;
}

function readAccessor(gltf, binaryChunk, accessorIndex) {
  const accessor = gltf.accessors?.[accessorIndex];
  if (!accessor) {
    throw new Error(`Missing accessor ${accessorIndex}`);
  }

  const bufferView = gltf.bufferViews?.[accessor.bufferView];
  if (!bufferView) {
    throw new Error(`Missing bufferView ${accessor.bufferView} for accessor ${accessorIndex}`);
  }

  const itemSize = getNumComponents(accessor.type);
  const ArrayType = getComponentArrayCtor(accessor.componentType);
  const componentByteSize = getComponentByteSize(accessor.componentType);
  const bufferViewOffset = bufferView.byteOffset || 0;
  const accessorOffset = accessor.byteOffset || 0;
  const byteOffset = bufferViewOffset + accessorOffset;
  const expectedLength = accessor.count * itemSize;

  if (bufferView.byteStride && bufferView.byteStride !== itemSize * componentByteSize) {
    const out = new Array(expectedLength);
    for (let i = 0; i < accessor.count; i += 1) {
      const itemByteOffset = byteOffset + i * bufferView.byteStride;
      const view = new ArrayType(binaryChunk.buffer, binaryChunk.byteOffset + itemByteOffset, itemSize);
      for (let j = 0; j < itemSize; j += 1) {
        out[i * itemSize + j] = view[j];
      }
    }
    return { accessor, array: out, itemSize };
  }

  const array = new ArrayType(
    binaryChunk.buffer,
    binaryChunk.byteOffset + byteOffset,
    expectedLength
  );

  return { accessor, array: Array.from(array), itemSize };
}

function approxIdentityScale(scale, epsilon = 1e-4) {
  if (!scale) return true;
  return Math.abs(scale[0] - 1) < epsilon && Math.abs(scale[1] - 1) < epsilon && Math.abs(scale[2] - 1) < epsilon;
}

function approxZeroTranslation(translation, epsilon = 1e-4) {
  if (!translation) return true;
  return Math.abs(translation[0]) < epsilon && Math.abs(translation[1]) < epsilon && Math.abs(translation[2]) < epsilon;
}

function approxIdentityRotation(rotation, epsilon = 1e-4) {
  if (!rotation) return true;
  return Math.abs(rotation[0]) < epsilon && Math.abs(rotation[1]) < epsilon && Math.abs(rotation[2]) < epsilon && Math.abs(rotation[3] - 1) < epsilon;
}

function inspectSkinning(gltf, binaryChunk) {
  const nodes = gltf.nodes || [];
  const meshes = gltf.meshes || [];
  const skins = gltf.skins || [];

  const report = {
    skins: [],
    meshes: [],
    suspiciousNodes: [],
  };

  nodes.forEach((node, index) => {
    const suspicious = [];
    if (!approxIdentityScale(node.scale)) suspicious.push(`scale=${JSON.stringify(node.scale)}`);
    if (!approxIdentityRotation(node.rotation)) suspicious.push(`rotation=${JSON.stringify(node.rotation)}`);
    if (!approxZeroTranslation(node.translation) && node.mesh == null && node.skin == null) suspicious.push(`translation=${JSON.stringify(node.translation)}`);
    if (suspicious.length) {
      report.suspiciousNodes.push({
        index,
        name: node.name || null,
        issues: suspicious,
      });
    }
  });

  skins.forEach((skin, skinIndex) => {
    const joints = (skin.joints || []).map((jointIndex) => nodes[jointIndex]?.name || `node:${jointIndex}`);
    let inverseBindCount = 0;
    if (typeof skin.inverseBindMatrices === "number") {
      const accessor = readAccessor(gltf, binaryChunk, skin.inverseBindMatrices);
      inverseBindCount = accessor.accessor.count;
    }
    report.skins.push({
      skinIndex,
      jointCount: skin.joints?.length || 0,
      inverseBindCount,
      skeletonRoot: skin.skeleton != null ? (nodes[skin.skeleton]?.name || `node:${skin.skeleton}`) : null,
      firstJoints: joints.slice(0, 12),
    });
  });

  nodes.forEach((node, nodeIndex) => {
    if (node.mesh == null) return;
    const mesh = meshes[node.mesh];
    (mesh.primitives || []).forEach((primitive, primitiveIndex) => {
      const jointsAccessorIndex = primitive.attributes?.JOINTS_0;
      const weightsAccessorIndex = primitive.attributes?.WEIGHTS_0;
      if (jointsAccessorIndex == null || weightsAccessorIndex == null) {
        report.meshes.push({
          node: node.name || `node:${nodeIndex}`,
          primitiveIndex,
          skinned: false,
        });
        return;
      }

      const joints = readAccessor(gltf, binaryChunk, jointsAccessorIndex);
      const weights = readAccessor(gltf, binaryChunk, weightsAccessorIndex);
      const vertexCount = weights.accessor.count;
      let minWeightSum = Infinity;
      let maxWeightSum = -Infinity;
      let offByMoreThanOnePercent = 0;
      let maxNonZeroInfluences = 0;
      let verticesWithMoreThan4 = 0;

      for (let i = 0; i < vertexCount; i += 1) {
        let weightSum = 0;
        let nonZero = 0;
        for (let j = 0; j < weights.itemSize; j += 1) {
          const weight = Number(weights.array[i * weights.itemSize + j] || 0);
          weightSum += weight;
          if (weight > 1e-4) nonZero += 1;
        }
        minWeightSum = Math.min(minWeightSum, weightSum);
        maxWeightSum = Math.max(maxWeightSum, weightSum);
        if (Math.abs(weightSum - 1) > 0.01) offByMoreThanOnePercent += 1;
        if (nonZero > maxNonZeroInfluences) maxNonZeroInfluences = nonZero;
        if (nonZero > 4) verticesWithMoreThan4 += 1;
      }

      report.meshes.push({
        node: node.name || `node:${nodeIndex}`,
        primitiveIndex,
        skinned: true,
        vertexCount,
        jointsAccessorType: joints.accessor.componentType,
        weightsAccessorType: weights.accessor.componentType,
        minWeightSum: Number(minWeightSum.toFixed(4)),
        maxWeightSum: Number(maxWeightSum.toFixed(4)),
        offByMoreThanOnePercent,
        maxNonZeroInfluences,
        verticesWithMoreThan4,
      });
    });
  });

  return report;
}

function main() {
  const targetArg = process.argv[2];
  const targetPath = targetArg
    ? path.resolve(process.cwd(), targetArg)
    : path.join(process.cwd(), "public", "models", "shima_rin", "rin_long_hair.glb");

  const { json, binaryChunk } = parseGlb(targetPath);
  const report = inspectSkinning(json, binaryChunk);

  console.log(`GLB: ${targetPath}`);
  console.log("\n[skins]");
  report.skins.forEach((skin) => console.log(JSON.stringify(skin, null, 2)));

  console.log("\n[skinned meshes]");
  report.meshes.forEach((mesh) => console.log(JSON.stringify(mesh, null, 2)));

  console.log("\n[suspicious nodes]");
  report.suspiciousNodes.slice(0, 80).forEach((node) => console.log(JSON.stringify(node, null, 2)));
}

main();
