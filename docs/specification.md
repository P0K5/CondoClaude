# Specification: Periodic-Review Inventory Control Simulator with Idling Policies

## 1. Overview

Browser-based SPA (no server). Rust→WebAssembly simulation engine running in a Web Worker. React/TypeScript frontend with visual graph editor (React Flow), Zustand state management, Tailwind CSS.

**Phases:**
- **Phase 1**: Simulation engine + IPA derivatives + layout editor + results visualization
- **Phase 2**: Optimization module (DFP, L-BFGS, Adam — pluggable)
- **Phase 3**: Batch experiments, parameter sweeps, comparison tools

**Project structure:**
- `engine/` — Rust library compiled to Wasm via `wasm-pack` + `wasm-bindgen`
- `frontend/` — Vite + React + TypeScript

---

## 2. Data Model

### 2.1 Entities

**Product:**
| Field | Type | Description |
|-------|------|-------------|
| `id` | string | Unique identifier |
| `name` | string | Display name |
| `demand_distribution` | enum | Gamma \| Normal \| Poisson \| Uniform \| Deterministic |
| `demand_mean` | float > 0 | μ |
| `demand_cv` | float ≥ 0 | σ/μ (0 = deterministic) |
| `backlog_cost` | float ≥ 0 | b[p] — only applied at sink |

**Machine:**
| Field | Type | Description |
|-------|------|-------------|
| `id` | string | Unique identifier |
| `name` | string | Display name |
| `capacity` | float > 0 | C_m per period |
| `rule` | enum | Priority \| LSR |

**Operation** (one processing step of a product at a machine):
| Field | Type | Description |
|-------|------|-------------|
| `id` | string | Unique identifier |
| `product_id` | string | Which product |
| `machine_id` | string | Which machine |
| `sequence_index` | int ≥ 1 | k in product's routing. **k=1 is sink, k=K_p is source.** |
| `tau` | float > 0 | Capacity consumed per unit (τ[k,p]) |
| `holding_cost` | float ≥ 0 | h[k,p] |
| `priority` | int | For Priority Rule (lower = higher priority) |

**Re-entrant flows:** Same machine_id can appear at multiple k values for one product. Each is a distinct operation with its own buffer and parameters.

### 2.2 Indexing Convention

- **k=1** = sink (closest to customer, demand subtracted here, backlog possible)
- **k=K_p** = source (closest to raw materials, unlimited upstream supply)
- k+1 is upstream, k-1 is downstream

### 2.3 Derived Structures

Per machine m:
- `J_m` = list of (k,p) operations assigned to m, sorted by priority
- `J_num[m]` = |J_m|
- `C_frac[k,p] = C_m / J_num[m]` (used as convergence target in optimization)

### 2.4 Policy Parameters (IMEBSP)

| Parameter | Description |
|-----------|------------|
| `Δ[k,p]` | Delta — optimization variable. Δ[k,p] ≥ 0 |
| `z[k,p] = Σ_{j=1}^{k} Δ[j,p]` | Echelon base-stock level (derived from deltas) |
| `Ī[k,p]` | Production bound. Finite = idling (IMEBSP). ∞ = no idling (MEBSP). |

### 2.5 State Variables

| Variable | Update Rule |
|----------|------------|
| `I[k,p](n)` | k=1: I += P[1] - d. k>1: I += P[k] - P[k-1] |
| `E[k,p](n)` | E += P[k] - d (incremental, all k) |
| `Y[k,p](n)` | Y += d - P[k] (incremental, all k). Y = z - E |
| `f[k,p](n)` | Production net needs (§3.1) |
| `P[k,p](n)` | Actual production after capacity allocation (§3.2) |

### 2.6 State Initialization

```
I[k,p](0) = Δ[k,p]
z[k,p]    = Σ_{j=1}^{k} Δ[j,p]
E[k,p](0) = z[k,p]
Y[k,p](0) = 0
P[k,p](0) = 0
```

### 2.7 Stability

Traffic intensity: `ρ_m = Σ_{(k,p) ∈ J_m} τ[k,p] · demand_mean[p] / C_m`

Must have ρ_m < 1 for all machines. Validate pre-run. Also check post-run: `cost(N) / cost(N/2) < 1.2`.

---

## 3. Simulation Loop

**Each period n, in this exact order:**

```
1. FOR each product p:
     Update I, E, Y using P(n-1) and d(n)     // §2.5
     Accumulate cost                            // §3.3
     (If IPA) Update derivative arrays          // §4.4, §4.7

2. Compute net needs f[k,p](n) for all (k,p)   // §3.1
   (If IPA) Compute ∂f/∂θ                      // §4.5

3. FOR each machine m:
     Apply production rule → P[k,p](n)         // §3.2
     (If IPA) Compute ∂P/∂θ                    // §4.6
```

Production at period n is consumed by inventory update at period n+1.

### 3.1 Production Net Needs

`temp = z[k,p] - E[k,p](n)`

**Source (k = K_p) — raw material, 3 branches:**
| Condition | f |
|-----------|---|
| temp > 0 AND temp ≤ Ī | temp |
| temp > Ī | Ī |
| temp ≤ 0 | 0 |

**Other operations (k < K_p) — feeds from upstream buffer, 4 branches:**
| Condition | f |
|-----------|---|
| temp > 0 AND temp ≤ I[k+1] AND temp ≤ Ī | temp |
| temp > 0 AND I[k+1] < temp AND I[k+1] ≤ Ī | I[k+1] |
| temp > 0 AND Ī < temp AND Ī < I[k+1] | Ī |
| temp ≤ 0 | 0 |

### 3.2 Production Rules

Operations at each machine sorted by priority before applying rule.

**Priority Rule:**
```
R = C_m
FOR each (k,p) in priority order:
  IF f·τ ≤ R: P = f, R -= τ·P
  ELSE: P = R/τ, R = 0
```

**LSR (Linear Scaling Rule):**
```
T = Σ f·τ over all ops on machine
IF T ≤ C_m: P = f for all
ELSE: g = C_m/T, P = g·f for all
```

### 3.3 Cost Model

```
C(n) = Σ_p [ (I[1,p] ≥ 0 ? h[1,p]·I[1,p] : -b[p]·I[1,p])     // sink: holding or backlog
           + Σ_{k=2}^{K_p} h[k,p]·I[k,p] ]                       // other: holding only
J = (1/N) · Σ C(n)
```

Backlog only at sink (k=1). Intermediate buffers always non-negative.

### 3.4 Idling Detection

Machine m is idle in period n when `Σ τ·P < C_m`. Idle fraction = idle_periods / N.

---

## 4. IPA Derivative Computation

IPA computes ∂J/∂Δ and ∂J/∂Ī from a single simulation run, alongside state updates.

### 4.1 Derivative Arrays

`top = Σ_p K_p` (total operations). All derivative matrices are top × top.

**For deltas (Δ):** Id, Ed, Yd, fd, pdd (top×top), Costd (top×1)
**For bounds (Ī):** Ib, Eb, Yb, fb, pdb (top×top), Costb (top×1)

**Initialization:**
```
Id = identity(top)
Ed = block lower-triangular (∂E[k]/∂Δ[j] = 1 for j≤k within same product)
Yd, fd, pdd = 0
Ib, Eb, Yb, fb, pdb = 0
```

### 4.2 Derivative Update — IEY

```
Sink (k=1):       ∂I/∂θ += ∂P[1]/∂θ
Intermediate (k>1): ∂I/∂θ += ∂P[k]/∂θ - ∂P[k-1]/∂θ
All k:             ∂E/∂θ += ∂P[k]/∂θ
                   ∂Y/∂θ -= ∂P[k]/∂θ
```

### 4.3 Derivative Update — Net Needs

**Source (k=K_p):**
| Branch | ∂f/∂Δ[j,p] | ∂f/∂Ī[j,p] |
|--------|-------------|-------------|
| f = temp | (j≤k ? 1 : 0) - ∂E/∂Δ | -∂E/∂Ī |
| f = Ī | 0 | (j==k ? 1 : 0) |
| f = 0 | 0 | 0 |

**Other (k<K_p):**
| Branch | ∂f/∂Δ | ∂f/∂Ī |
|--------|-------|-------|
| f = temp | (j≤k ? 1 : 0) - ∂E/∂Δ | -∂E/∂Ī |
| f = I[k+1] | ∂I[k+1]/∂Δ | ∂I[k+1]/∂Ī |
| f = Ī | 0 | (j==k ? 1 : 0) |
| f = 0 | 0 | 0 |

### 4.4 Derivative Update — Production Rules

**Priority Rule** — track cumulative `pdd_sum` per machine:
| Condition | ∂P/∂θ | pdd_sum |
|-----------|-------|---------|
| f ≤ remaining/τ | ∂f/∂θ | += τ·∂P/∂θ |
| f > remaining/τ | -pdd_sum/τ | += τ·∂P/∂θ (→ 0) |

**LSR** — when g = C_m/T < 1:
```
∂g/∂θ = -C_m · (Σ τ·∂f/∂θ) / T²
∂P/∂θ = ∂f/∂θ · g + f · ∂g/∂θ
```
When T ≤ C_m: ∂P/∂θ = ∂f/∂θ.

### 4.5 Derivative Update — Cost

```
k=1: ∂C/∂θ += (I≥0 ? h : -b) · ∂I/∂θ
k>1: ∂C/∂θ += h · ∂I/∂θ
```

Final: `∂J/∂Δ[j] = Costd[j]/N`, `∂J/∂Ī[j] = Costb[j]/N`

### 4.6 Masking

- `d_mask[j]=1` → skip all ∂/∂Δ[j]. `b_mask[j]=1` → skip all ∂/∂Ī[j].
- `dv` flag: 1=deltas only, 2=bounds only, 3=both.

---

## 5. Demand Generation

| Distribution | Sampling |
|-------------|----------|
| **Gamma** (default) | Erlang: n=round(1/cv²), generate n exponentials X_i = -ln(1-U_i)/λ where λ=1/mean, d = mean(X_i) |
| **Normal** | d = μ + μ·cv·Z, Z~N(0,1), truncate at 0 |
| **Poisson** | d ~ Poisson(μ), CV fixed at 1/√μ |
| **Uniform** | d ~ U(μ(1-√3·cv), μ(1+√3·cv)), error if cv > 1/√3 |
| **Deterministic** | d = μ every period |

**Pre-generate** all demand d[p][n] before simulation loop using a seeded PRNG. Same seed = same demands = reproducible results. Sub-seeds per replication: `sub_seed[r] = master_seed + r`.

---

## 6. Simulation Engine API

### 6.1 Modes (flag-based)

| Flag | Additional Output |
|------|-------------------|
| `trackInventories` | I[k,p](n) time-series |
| `trackIdling` | Per-machine idle fraction |
| `computeIPA` | ∂J/∂Δ, ∂J/∂Ī gradients |

### 6.2 Input (JSON → Wasm)

```typescript
interface SimulationConfig {
  products: Product[];
  machines: Machine[];
  operations: Operation[];
  policy: {
    deltas: Record<string, number>;   // "k,p" → value
    bounds: Record<string, number>;   // "k,p" → value (Infinity for MEBSP)
  };
  simulation: {
    periods: number;
    replications: number;
    warmup: number;
    seed: number;
    mode: { trackInventories: boolean; trackIdling: boolean; computeIPA: boolean; };
    ipaConfig?: {
      derivativeTarget: "deltas" | "bounds" | "both";
      deltaMask?: boolean[];
      boundMask?: boolean[];
    };
  };
}
```

### 6.3 Output (Wasm → JSON)

```typescript
interface SimulationResult {
  status: "success" | "cancelled" | "error";
  error?: string;
  seed: number;
  summary: {
    meanCost: number;
    stdDev: number;
    confidenceInterval: [number, number];
    costPerReplication: number[];
    holdingCostTotal: number;
    backlogCostTotal: number;
    stabilityRatio: number;   // cost(N)/cost(N/2), warn if > 1.2
  };
  computedBaseStocks?: Record<string, number>;
  inventoryPaths?: Record<string, number[]>;
  idlingStats?: {
    perMachine: Record<string, number>;       // idle fraction %
    perPeriod?: Record<string, boolean[]>;
  };
  ipaGradients?: {
    dJ_dDelta: Record<string, number>;
    dJ_dBound: Record<string, number>;
  };
}
```

### 6.4 Progress (Worker → UI)

```typescript
interface ProgressMessage {
  type: "progress";
  replication: number;
  totalReplications: number;
  percentComplete: number;
}
```

### 6.5 Validation (pre-run)

1. All products have complete routings (contiguous k=1..K_p)
2. All operations reference valid machines
3. ρ_m < 1 for all machines
4. All costs, capacities, tau > 0
5. Δ ≥ 0, Ī ≥ 0
6. Demand params valid (mean > 0, cv ≥ 0)

---

## 7. Frontend

### 7.1 Tech Stack

React + TypeScript, Vite, React Flow, Zustand, Tailwind CSS, charting library (Recharts/visx/Chart.js).

### 7.2 Layout Editor

Visual canvas with three node types (Raw Material, Machine, Sink) and directed edges. Must support re-entrant flows: multiple edges between same nodes, self-loops, cycles. Edges carry: product_id, operation_sequence_index, tau, holding_cost, priority.

Auto-extracts routing data structure from graph topology. Validates continuously (complete routings, contiguous k, no orphans, all fields filled).

### 7.3 Preset Systems

| Preset | Products | Machines | Key Property |
|--------|----------|----------|-------------|
| Single Product Tandem | 1 | 3 | Serial flow |
| Criss Cross | 2 | 2 | Shared machines |
| Entangled | 3 | 3 | Complex sharing |
| Lu & Kumar | 2 | 2 | Re-entrant |

Each loads with default parameters matching thesis test cases.

### 7.4 Configuration Panel

- Policy: per-operation Δ[k,p] and Ī[k,p] fields. Computed z[k,p] read-only. IMEBSP/MEBSP toggle.
- Demand: per-product distribution, mean, CV. Distribution preview histogram.
- Simulation: N (default 21000), R, warmup, seed (editable, with Random/Copy buttons), mode checkboxes.

### 7.5 Results Dashboard

- Summary: mean cost ± CI, holding/backlog breakdown, stability ratio, seed displayed with Copy button
- Inventory plots: selectable buffers, zoom/pan, overlay multiple
- Idling: bar chart per machine
- IPA gradients: table with color-coded magnitudes
- Heat-map: overlay gradient/variance data on layout graph

### 7.6 Data Management

- **Save/Load**: JSON file (schema below). Auto-save to localStorage.
- **Export**: CSV (time-series, summary). PNG/SVG for charts.
- **Run history**: IndexedDB. Browse, compare, rerun with same seed.

---

## 8. Configuration File Schema

```json
{
  "version": "1.0",
  "metadata": { "name": "", "description": "", "createdAt": "", "modifiedAt": "" },
  "layout": {
    "nodes": [{ "id": "", "type": "rawMaterial|machine|sink", "position": {"x":0,"y":0}, "data": {} }],
    "edges": [{ "id": "", "source": "", "target": "", "data": {
      "product_id": "", "operation_sequence_index": 1, "tau": 1.0, "holding_cost": 1.0, "priority": 1
    }}]
  },
  "products": [{ "id": "", "name": "", "demand_distribution": "gamma", "demand_mean": 1.0, "demand_cv": 0.5, "backlog_cost": 10.0 }],
  "policy": { "deltas": {"k,p": 5.0}, "bounds": {"k,p": "Infinity"} },
  "simulationDefaults": { "periods": 21000, "replications": 10, "warmup": 1000, "seed": 42,
    "mode": { "trackInventories": true, "trackIdling": true, "computeIPA": false }
  }
}
```

---

## 9. Optimization (Phase 2)

### 9.1 Architecture

All algorithms implement a shared trait:

```rust
trait Optimizer {
    fn initialize(&mut self, params: &PolicyParams, config: &OptimizerConfig);
    fn step(&mut self, gradients: &Gradients, cost: f64) -> PolicyParams;
    fn has_converged(&self) -> bool;
    fn get_history(&self) -> &[OptimizationStep];
}
```

**Optimization modes:** deltas-only (Ī=∞), bounds-only (Δ fixed), alternating (bounds→deltas→repeat until |cost_diff| < 0.01).

### 9.2 Constraint Handling

| Constraint | Rule | Action |
|-----------|------|--------|
| Δ → 0 | Rule 1 | First: set to 0.1. Next iteration: mask permanently |
| Δ ≈ bound value | conv2B | Snap within 1e-4. Reset H |
| Δ ≈ C_frac | dconv2C | Snap within 1e-3. Reset H |
| Ī < mean_demand | Rule 2 | Push toward mean_demand |
| Ī > 0.95·max_demand | Rule 3 | Push toward 0.95·max_demand |
| Ī ≈ C_frac | conv2C | Snap to C_frac |

**Masking:** When gradient = 0 or parameter hits boundary, mask it (exclude from Hessian, skip derivatives). Reduces dimensionality progressively.

### 9.3 DFP (Davidon-Fletcher-Powell)

**Hessian update (BFGS):**
```
H = H + (p·pᵀ)/(pᵀ·q) - (H·q·qᵀ·H)/(qᵀ·H·q)
p = step taken, q = ∇J_new - ∇J_old
Reset H = I when q = 0 or after constraint snapping.
```

**Search direction:** `d = -H·∇J / ||H·∇J||`

**Line search:** Golden section on feasible interval [A,B]. Ratio φ = 2/(1+√5). Converge to 1e-5.

**Feasible interval:**
- Deltas: ensure Δ > 0 along direction (final-stage deltas may be 0)
- Bounds: ensure mean_demand ≤ Ī ≤ 0.95·max_demand

**Bounds optimization envelope:** Start with envelope ∝ op_index/10000. Each alternation: envelope *= 0.5. Each iteration: bounds += envelope, envelope *= 0.7.

**Convergence:** |ΔJ| < 1e-6 (deltas) or 1e-4 (bounds). ||∇J|| < 1e-2. Joint: |bounds_cost - deltas_cost| < 0.01. Max 3000 iterations.

| Parameter | Default |
|-----------|---------|
| max_iterations | 3000 |
| gradient_tol | 1e-2 |
| cost_tol_deltas | 1e-6 |
| cost_tol_bounds | 1e-4 |
| line_search_tol | 1e-5 |
| joint_tol | 1e-2 |
| enable_constraint_snapping | true |

### 9.4 L-BFGS

Approximates inverse Hessian using last m (s,y) pairs. O(m·top) memory vs O(top²).

**Two-loop recursion:**
```
q = ∇J
FOR i = k-1 down to k-m:
  α_i = ρ_i · sᵢᵀ·q;  q -= α_i·y_i
r = γ_k·q  where γ_k = sᵀ·y / yᵀ·y
FOR i = k-m up to k-1:
  β = ρ_i · yᵢᵀ·r;  r += (α_i - β)·s_i
direction = -r
```

**Line search:** Backtracking Armijo. Start α=1.0, shrink by 0.5 until `J(θ+α·d) ≤ J(θ) + c₁·α·∇Jᵀ·d`. Optional Wolfe curvature condition.

**Constraints:** Projection after each update: `Δ = max(0, Δ)`, `Ī = max(mean_demand, Ī)`. Skip (s,y) pair when yᵀ·s ≤ 0. Convergence uses projected gradient norm. Optionally enable DFP snapping rules post-projection.

| Parameter | Default |
|-----------|---------|
| history_size (m) | 10 |
| max_iterations | 3000 |
| gradient_tol | 1e-2 |
| cost_tol | 1e-5 |
| armijo_c1 | 1e-4 |
| line_search_shrink | 0.5 |
| max_line_search_steps | 20 |
| wolfe_c2 | 0.9 |

### 9.5 Adam

First-order adaptive gradient descent. O(top) memory. One simulation per step (no line search).

**Update:**
```
m = β₁·m + (1-β₁)·g           // first moment
v = β₂·v + (1-β₂)·g²          // second moment (element-wise)
m̂ = m/(1-β₁ᵗ)                 // bias correction
v̂ = v/(1-β₂ᵗ)
θ -= α · m̂/(√v̂ + ε)           // element-wise
```

**Learning rate schedule:**
```
t ≤ warmup_steps:  α_t = α · t / warmup_steps
t > warmup_steps:  α_t = α · warmup_steps / (warmup_steps + 0.01·(t - warmup_steps))
```

**Constraints:** Same projection as L-BFGS.

**Seed modes:** "fixed" = same seed per iteration (deterministic gradients). "varying" = new seed each (stochastic, smoothed by moment averaging).

| Parameter | Default |
|-----------|---------|
| learning_rate (α) | 0.01 |
| beta1 | 0.9 |
| beta2 | 0.999 |
| epsilon | 1e-8 |
| max_iterations | 5000 |
| gradient_tol | 1e-2 |
| cost_tol | 1e-5 |
| warmup_steps | 50 |
| seed_mode | "fixed" |
| gradient_averaging | 1 |

### 9.6 Algorithm Comparison

| Property | DFP | L-BFGS | Adam |
|----------|-----|--------|------|
| Convergence | Superlinear | Superlinear | Linear |
| Memory | O(top²) | O(m·top) | O(top) |
| Sim evals/step | 3–10 | 1–5 | 1 |
| Constraint handling | Custom rules | Projection | Projection |
| Noise robustness | Low | Medium | High |

**Recommended:** DFP for small proven systems. L-BFGS for larger systems or when DFP oscillates. Adam as warm-start (50–100 iterations) before switching to L-BFGS/DFP. UI should support **algorithm chaining** (continue from previous result).

### 9.7 Optimization UI

- Algorithm dropdown, mode selector (deltas/bounds/alternating), convergence params with defaults
- Start/Pause/Resume/Cancel. Live cost trajectory plot. Parameter table updating live.
- Results: optimal params, cost improvement %, initial vs optimal comparison.
- "Continue with..." button for algorithm chaining.

---

## 10. Performance Targets

- 21,000 periods, Criss Cross (2 products, 2 machines): < 1s cost-only, < 3s with IPA
- 100,000 periods, 5 machines, 3 products: < 5s
- IPA overhead: < 3x vs cost-only
- UI never blocks (Web Worker isolation)
