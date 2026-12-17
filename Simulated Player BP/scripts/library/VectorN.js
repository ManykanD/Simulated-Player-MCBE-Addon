const isVecNSymbol = Symbol('isVecN');

// This is used for if there is no parameters for the VectorN.
const DEFAULT_COMPONENTS = [0];

// Helper to get property label based on 1-based index
function getLabel(i) {
    if (i === 1) return 'x';
    if (i === 2) return 'y';
    if (i === 3) return 'z';
    const idx = 26 - i;
    if (idx >= 0) return String.fromCharCode(97 + idx); // w down to a
    return `x${i}`; // x27, x28, etc.
}

// Helper to get all labels for a given dimension size
function getLabelsForSize(size) {
    const labels = [];
    for (let i = 1; i <= size; i++) {
        labels.push(getLabel(i));
    }
    return labels;
}

// Matrix determinant helper needed for cofactor expansion

/**
 * Computes the determinant of a square matrix using cofactor expansion.
 * @param {number[][]} matrix - An N x N square matrix.
 * @returns {number} The scalar determinant.
 */
function getDeterminant(matrix) {
    const n = matrix.length;
    if (n === 1) return matrix[0][0];
    if (n === 2) return matrix[0][0] * matrix[1][1] - matrix[0][1] * matrix[1][0];

    let det = 0;
    for (let col = 0; col < n; col++) {
        const subMatrix = [];
        for (let row = 1; row < n; row++) {
            const subRow = [];
            for (let c = 0; c < n; c++) {
                if (c !== col) subRow.push(matrix[row][c]);
            }
            subMatrix.push(subRow);
        }
        const sign = col % 2 === 0 ? 1 : -1;
        det += sign * matrix[0][col] * getDeterminant(subMatrix);
    }
    return det;
}

/**
 * Creates an arbitrary N-dimensional vector.
 * Supports direct parameters, coordinate arrays, or dimensional labeled objects.
 * Intercepted via Proxy to support dynamic dimensional queries (e.g., `vec.isVec4`) and custom logging formats.
 * 
 * @example
 * const v1 = VectorN(1, 2, 3);
 * const v2 = VectorN([1, 2, 3, 4]);
 * const v3 = VectorN({ x: 1, y: 2, z: 3, w: 4 });
 * 
 * @param {...(number|number[]|Object)} args Vector numeric coordinates, array of coordinates, or coordinate maps.
 * @returns {VectorN & Object<string, number> & Object<string, boolean>} A proxy-wrapped VectorN instance.
 */
export function VectorN(...args) {
    // Handle array or spread arguments
    let components = args;
    if (args.length === 1 && Array.isArray(args[0])) {
        components = args[0];
    } else if (args.length === 1 && typeof args[0] === 'object' && args[0] !== null) {
        if (args[0][isVecNSymbol]) return args[0];
        // Parse from object properties (x, y, z, etc.)
        components = [];
        let i = 1;
        while (true) {
            const label = getLabel(i);
            if (label in args[0]) {
                components.push(Number(args[0][label]));
                i++;
            } else {
                break;
            }
        }
    }

    // Default to a 1D zero vector if no components provided
    if (components.length === 0) {
        components = DEFAULT_COMPONENTS;
    }

    // Ensure all values are numbers
    components = components.map(v => Number(v) || 0);

    // Factory/Constructor unification
    const instance = Object.create(VectorN.prototype);

    // Define the hidden array of values and dynamic properties
    Object.defineProperty(instance, '_components', { value: components, writable: false });

    // Assign a dimension-specific tracking property symbol to the instance
    const dimensionSymbol = Symbol.for(`isVecN${components.length}`);
    Object.defineProperty(instance, dimensionSymbol, { value: true, writable: false });

    components.forEach((val, index) => {
        const label = getLabel(index + 1);
        Object.defineProperty(instance, label, {
            get: () => components[index],
            enumerable: true,
            configurable: true
        });
    });

    // Wrap the instance with a Proxy to handle dynamic `isVec[N]` checks
    return new Proxy(instance, {
        get(target, prop, receiver) {
            if (typeof prop === 'string' && prop.startsWith('isVec')) {
                const dimStr = prop.slice(5);
                // Check if the remaining string is a valid positive integer
                if (/^\d+$/.test(dimStr)) {
                    const targetDim = parseInt(dimStr, 10);
                    return target._components.length === targetDim;
                }
            }

            if (prop === 'toString') {
                return function () {
                    return `Vector${target._components.length}(${target._components.join(', ')})`;
                };
            }

            return Reflect.get(target, prop, receiver);
        }
    });
}

// Static Generators

/**
 * Generates an N-dimensional zero vector.
 * @param {number} [n=3] The target dimension size.
 * @returns {VectorN} An N-dimensional zero vector.
 */
VectorN.zero = function (n = 3) {
    const comps = new Array(n).fill(0);
    return VectorN(comps);
};

/**
 * Generates an N-dimensional one vector.
 * @param {number} [n=3] The target dimension size.
 * @returns {VectorN} An N-dimensional zero vector.
 */
VectorN.one = function (n = 3) {
    const comps = new Array(n).fill(1)
    return VectorN(comps)
}

/**
 * Generates an N-dimensional random vector between specified ranges.
 * @param {number} [n=3] The target dimension size.
 * @param {number} [min=0] The lower bounds of the random generation scale.
 * @param {number} [max=1] The upper bounds of the random generation scale.
 * @returns {VectorN} An N-dimensional randomized vector.
 */
VectorN.random = function (n = 3, min = 0, max = 1) {
    const comps = [];
    for (let i = 0; i < n; i++) {
        comps.push(Math.random() * (max - min) + min);
    }
    return VectorN(comps);
};

// Static Methods

/**
 * Calculates the total length (magnitude) of the vector.
 * @param {VectorN} vec The target vector.
 * @returns {number} The geometric magnitude length.
 */
VectorN.magnitude = function (vec) {
    return Math.sqrt(vec._components.reduce((sum, val) => sum + val * val, 0));
};

/**
 * Normalizes a vector to a length magnitude unit scale of 1.
 * @param {VectorN} vec The target vector.
 * @returns {VectorN} A unit vector pointing in the original trajectory vector direction.
 */
VectorN.normalize = function (vec) {
    const l = VectorN.magnitude(vec);
    if (l === 0) return VectorN(vec._components.map(() => 0));
    return VectorN(vec._components.map(v => v / l));
};

/**
 * Calculates the scalar dot product between two vectors.
 * Spaces out missing dimensions with trailing fallback zeros if dimensions are asymmetric.
 * @param {VectorN} a First vector instance.
 * @param {VectorN} b Second vector instance.
 * @returns {number} The computed scalar sum value.
 */
VectorN.dot = function (a, b) {
    const size = Math.max(a._components.length, b._components.length);
    let sum = 0;
    for (let i = 0; i < size; i++) {
        sum += (a._components[i] || 0) * (b._components[i] || 0);
    }
    return sum;
};

/**
 * Computes the generalized cross product via cofactor matrix expansion.
 * Requires exactly (N - 1) vectors to identify a uniform perpendicular axis vector inside an N-Dimensional space.
 * 
 * @example
 * // 3D Cross Product (requires 2 inputs)
 * VectorN.cross(v1, v2)
 * // 4D Cross Product (requires 3 inputs)
 * VectorN.cross(v1, v2, v3)
 * 
 * @param {...VectorN} vectors The series of N-1 vectors to evaluate.
 * @throws {Error} If target vector counts do not match N - 1 parameters constraint.
 * @returns {VectorN} The singular perpendicular resultant VectorN axis vector.
 */
VectorN.cross = function (...vectors) {
    // If passed as an array of vectors or direct arguments
    let vecs = vectors;
    if (vectors.length === 1 && Array.isArray(vectors[0])) {
        vecs = vectors[0];
    }

    if (vecs.length === 0) {
        throw new Error("VectorN.cross: Requires at least 1 vector.");
    }

    // Determine target dimension space (N) from the vectors provided
    const n = vecs[0]._components.length;

    // Check constraint: Must have exactly N - 1 vectors
    if (vecs.length !== n - 1) {
        throw new Error(`VectorN.cross: Requires exactly ${n - 1} vectors for a ${n}D cross product. Received ${vecs.length}.`);
    }

    // Map vectors into row arrays padded to the target dimension space
    const rows = vecs.map(v => {
        const comps = [];
        for (let i = 0; i < n; i++) {
            comps.push(v._components[i] || 0);
        }
        return comps;
    });

    const components = [];

    // Run cofactor loop across columns
    for (let col = 0; col < n; col++) {
        const subMatrix = [];
        for (let row = 0; row < rows.length; row++) {
            const subRow = [];
            for (let c = 0; c < n; c++) {
                if (c !== col) {
                    subRow.push(rows[row][c]);
                }
            }
            subMatrix.push(subRow);
        }

        // Apply alternating matrix signs based on column index
        const sign = col % 2 === 0 ? 1 : -1;
        components.push(sign * getDeterminant(subMatrix));
    }

    return VectorN(components);
};

/**
 * Determines the angle (in radians) between two multi-dimensional vectors.
 * @param {VectorN} a First vector instance.
 * @param {VectorN} b Second vector instance.
 * @returns {number} The delta angle value in radians.
 */
VectorN.angleBetween = function (a, b) {
    return Math.acos(VectorN.dot(a, b) / (VectorN.magnitude(a) * VectorN.magnitude(b)));
};

/**
 * Performs vector component subtraction (a - b).
 * @param {VectorN} a Base source vector.
 * @param {VectorN} b Truncating modification vector components.
 * @returns {VectorN} A new combined structural delta displacement vector.
 */
VectorN.subtract = function (a, b) {
    const size = Math.max(a._components.length, b._components.length);
    const comps = [];
    for (let i = 0; i < size; i++) comps.push((a._components[i] || 0) - (b._components[i] || 0));
    return VectorN(comps);
};

/**
 * Performs vector component addition (a + b).
 * @param {VectorN} a Base source vector.
 * @param {VectorN} b Adding modifications vector components.
 * @returns {VectorN} A combined vector sum result.
 */
VectorN.add = function (a, b) {
    const size = Math.max(a._components.length, b._components.length);
    const comps = [];
    for (let i = 0; i < size; i++) comps.push((a._components[i] || 0) + (b._components[i] || 0));
    return VectorN(comps);
};

/**
 * Scales a vector uniformly by a number factor scalar, or item-wise via another configuration vector.
 * @param {VectorN} vec Target input vector instance.
 * @param {number|VectorN} num Uniform number scaling multiplier or axis component mapping configurations.
 * @returns {VectorN} Modulated scaled coordinate vector structure.
 */
VectorN.scale = function (vec, num) {
    if (typeof num === 'number') {
        return VectorN(vec._components.map(v => v * num));
    }
    // Component-wise scaling with another vector
    const size = Math.max(vec._components.length, num._components.length);
    const comps = [];
    for (let i = 0; i < size; i++) comps.push((vec._components[i] || 0) * (num._components[i] || 0));
    return VectorN(comps);
};

// Check if an object is any dimension VectorN

/**
 * Confirms whether an input entity is a valid structural VectorN instance.
 * @param {*} vec The object checking context target evaluation instance.
 * @returns {boolean} True if the entity contains an active generated vector property label key.
 */
VectorN.isVecN = function (vec) {
    if (!vec || !vec._components) return false;
    const dimensionSymbol = Symbol.for(`isVec${vec._components.length}`);
    return !!vec[dimensionSymbol];
};

// Check specifically if an object matches a target dimension size

/**
 *  Assesses whether a target vector matches a precise dimensional constraint size.
 * @param {*} vec The checking context target evaluation instance.
 * @param {number} dimension Target numerical size evaluation matching comparison criteria.
 * @returns {boolean} True if matching dimensions sizes perfectly.
*/
VectorN.isVecNDim = function (vec, dimension) {
    if (!vec) return false;
    return !!vec[Symbol.for(`isVec${dimension}`)];
};

/**
 * Rounds all vector structural metrics downward utilizing Math.floor computations.
 * @param {VectorN} vec Target input vector instance.
 * @returns {VectorN} Structural integer coordinate transformations elements mapping.
*/
VectorN.floor = function (vec) {
    return VectorN(vec._components.map(v => Math.floor(v)));
};

/**
 * Projects vector a onto vector b.
 * @param {VectorN} a Target input vector instance.
 * @param {VectorN} b Base framework tracking reference plane vector structure projection context.
 * @returns {VectorN} Resulting spatial tracking coordinate maps.
*/
VectorN.projection = function (a, b) {
    const dotB = VectorN.dot(b, b);
    if (dotB === 0) return VectorN(b._components.map(() => 0));
    return VectorN.scale(b, VectorN.dot(a, b) / dotB);
};

/**
 * Rejects vector a from vector b.
 * @param {VectorN} a Target input vector instance.
 * @param {VectorN} b Base framework spatial constraints system boundary.
 * @returns {VectorN} Orthogonal extraction modifications matrix layer.
*/
VectorN.rejection = function (a, b) {
    return VectorN.subtract(a, VectorN.projection(a, b));
};

/**
 * Computes the reflection of a vector across a surface normal.
 * @param {VectorN} v The incident vector.
 * @param {VectorN} n The surface normal vector.
 * @returns {VectorN} The reflected vector.
*/
VectorN.reflect = function (v, n) {
    return VectorN.subtract(v, VectorN.scale(n, 2 * VectorN.dot(v, n)));
};

/**
 * Linearly interpolates between two vectors.
 * @param {VectorN} a The starting vector (t = 0).
 * @param {VectorN} b The destination vector (t = 1).
 * @param {number} t The interpolation factor (typically between 0 and 1).
 * @returns {VectorN} The interpolated vector.
*/
VectorN.lerp = function (a, b, t) {
    return VectorN.add(VectorN.scale(a, 1 - t), VectorN.scale(b, t));
};

/**
 * Calculates the Euclidean distance between two vectors.
 * @param {VectorN} a The first vector coordinate point.
 * @param {VectorN} b The second vector coordinate point.
 * @returns {number} The distance value.
*/
VectorN.distance = function (a, b) {
    return VectorN.magnitude(VectorN.subtract(a, b));
};

/**
 * Parses and wraps an array, instance, or object into a VectorN container.
 * @param {number[]|Object} object The raw source data to parse.
 * @returns {VectorN} A new VectorN instance.
*/
VectorN.from = function (object) {
    return VectorN(object);
};

/**
 * Compares two vectors component-by-component, returning a bounding box of minimum and maximum vectors.
 * @param {VectorN} vec1 The first comparison vector.
 * @param {VectorN} vec2 The second comparison vector.
 * @returns {[VectorN, VectorN]} An array where index 0 is the min vector and index 1 is the max vector.
*/
VectorN.sort = function (vec1, vec2) {
    const size = Math.max(vec1._components.length, vec2._components.length);
    const minComps = [];
    const maxComps = [];
    for (let i = 0; i < size; i++) {
        const v1 = vec1._components[i] || 0;
        const v2 = vec2._components[i] || 0;
        minComps.push(Math.min(v1, v2));
        maxComps.push(Math.max(v1, v2));
    }
    return [VectorN(minComps), VectorN(maxComps)];
};

/**
 * Truncates floating point fractions on vector components to a fixed number of decimals.
 * @param {VectorN} vec The target vector to truncate.
 * @param {number} decimals The number of decimal places to keep.
 * @returns {VectorN} A new vector with truncated values.
*/
VectorN.truncate = function (vec, decimals) {
    const factor = Math.pow(10, decimals);
    return VectorN(vec._components.map(v => Math.trunc(v * factor) / factor));
};

// Prototype Methods
VectorN.prototype[isVecNSymbol] = true;
VectorN.prototype.distance = function (vec) { return VectorN.distance(this, vec); };
VectorN.prototype.lerp = function (vec, t) { return VectorN.lerp(this, vec, t); };
VectorN.prototype.projection = function (vec) { return VectorN.projection(this, vec); };
VectorN.prototype.reflect = function (vec) { return VectorN.reflect(this, vec); };
VectorN.prototype.rejection = function (vec) { return VectorN.rejection(this, vec); };
VectorN.prototype.cross = function (vec) { return VectorN.cross(this, vec); };
VectorN.prototype.dot = function (vec) { return VectorN.dot(this, vec); };
VectorN.prototype.floor = function () { return VectorN.floor(this); };
VectorN.prototype.add = function (vec) { return VectorN.add(this, vec); };
VectorN.prototype.subtract = function (vec) { return VectorN.subtract(this, vec); };
VectorN.prototype.scale = function (num) { return VectorN.scale(this, num); };
VectorN.prototype.truncate = function (decimals) { return VectorN.truncate(this, decimals); };

Object.defineProperty(VectorN.prototype, 'length', {
    get: function () { return VectorN.magnitude(this); }
});

Object.defineProperty(VectorN.prototype, 'normalized', {
    get: function () { return VectorN.normalize(this); }
});

VectorN.prototype.toString = function () {
    return `VectorN(${this._components.join(', ')})`;
};
