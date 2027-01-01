// Dibuja el modelo y el encofrado con three.js. Solo recibe geometría y colores.
import {
  AmbientLight, BatchedMesh, Box3, BufferAttribute, BufferGeometry, Color, DirectionalLight, DoubleSide, HemisphereLight, LineBasicMaterial,
  LineSegments, Mesh, MeshLambertMaterial, PerspectiveCamera, Raycaster, Scene, ShapeUtils, Sphere, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export const COLORES = { concreto: '#c9ced6', resto: '#566074', elegido: '#facc15', costado: '#3b82f6', fondo: '#f97316' };
const color = Object.fromEntries(Object.entries(COLORES).map(([k, v]) => [k, new Color(v)]));
const LEJOS = 5000;    // m: más allá del centro del modelo, una pieza está suelta
const UNIDAD = 1e-4;   // el servidor responde en 0,1 mm

/** Triángulos de un paño plano con huecos. Miran hacia fuera, como el contorno que manda el servidor. */
export function triangular(contornos) {
  const anillos = contornos.map((c) => Array.from({ length: c.length / 3 }, (_, i) => new Vector3(c[3 * i] * UNIDAD, c[3 * i + 1] * UNIDAD, c[3 * i + 2] * UNIDAD)));
  const n = new Vector3(), b = new Vector3();
  anillos[0].forEach((p, i, a) => n.add(b.crossVectors(p, a[(i + 1) % a.length])));
  const eje = ['x', 'y', 'z'].reduce((m, k) => (Math.abs(n[k]) > Math.abs(n[m]) ? k : m));
  const [u, v] = ['x', 'y', 'z'].filter((k) => k !== eje);
  const plano = anillos.map((a) => a.map((p) => new Vector2(p[u], p[v])));
  // earcut quiere el contorno en un sentido y los huecos en el contrario.
  plano.forEach((a, i) => { if (ShapeUtils.isClockWise(a) === (i === 0)) { a.reverse(); anillos[i].reverse(); } });
  const puntos = anillos.flat(), c = new Vector3();
  const triangulos = ShapeUtils.triangulateShape(plano[0], plano.slice(1)).flatMap(([i, j, k]) => {
    b.subVectors(puntos[j], puntos[i]).cross(c.subVectors(puntos[k], puntos[i]));
    return b.dot(n) < 0 ? [i, k, j] : [i, j, k];
  });
  return { anillos, puntos, triangulos };
}

export function crearEscena(lienzo, alElegir) {
  const render = new WebGLRenderer({ canvas: lienzo, antialias: true, alpha: true });
  render.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const escena = new Scene(), camara = new PerspectiveCamera(45, 1, 0.1, 1000);
  camara.up.set(0, 0, 1);
  // Con luz también desde abajo: los fondos de losa se miran desde ahí.
  const sol = new DirectionalLight('#ffffff', 1.4);
  escena.add(new AmbientLight('#ffffff', 0.7), new HemisphereLight('#ffffff', '#b9c4d6', 1.1), sol, sol.target);
  const mandos = new OrbitControls(camara, lienzo);

  // Se dibuja solo cuando algo cambia: un bucle fijo gasta batería sin motivo.
  let pedido = 0;
  const esfera = new Sphere();   // todo el modelo
  const eje = new Vector3();
  const dibujar = () => {
    pedido ||= requestAnimationFrame(() => {
      pedido = 0;
      // Planos de corte ceñidos al modelo: con holgura, una cara tapada asoma por delante de otra cercana.
      const d = camara.position.distanceTo(esfera.center), r = esfera.radius || 1;
      camara.near = Math.max(d - r, r / 2000); camara.far = d + r * 1.01; camara.updateProjectionMatrix();
      // La luz va con la cámara, algo a su izquierda y por encima: de frente, dos fachadas salen del mismo gris.
      const lado = camara.position.distanceTo(mandos.target);
      sol.position.copy(camara.position).addScaledVector(eje.setFromMatrixColumn(camara.matrix, 0), -0.8 * lado).addScaledVector(eje.setFromMatrixColumn(camara.matrix, 1), 0.4 * lado);
      sol.target.position.copy(mandos.target);
      render.render(escena, camara);
    });
  };
  mandos.addEventListener('change', dibujar);
  lienzo.addEventListener('webglcontextrestored', dibujar);   // el móvil lo descarta al cambiar de aplicación
  let encuadrar = null;   // encuadre pedido antes de conocer el tamaño (modelo cargado en otra sección)
  const tamano = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = lienzo.parentElement;
    if (!w || !h) return;
    render.setSize(w, h, false); camara.aspect = w / h; camara.updateProjectionMatrix(); dibujar();
    if (encuadrar) { const f = encuadrar; encuadrar = null; f(); }
  });
  tamano.observe(lienzo.parentElement);

  let modelo = null, cajas = [], cerca = new Box3(), encofrado = null, lineas = null, tramos = [];
  const quitar = (o) => { if (o) { escena.remove(o); o.geometry?.dispose(); o.material?.dispose(); o.dispose?.(); } };

  // ── Elegir con un clic, no al girar ──
  let desde = null;
  const abajo = (e) => { desde = e.isPrimary ? [e.clientX, e.clientY] : null; };
  const arriba = (e) => {
    if (!desde || Math.hypot(e.clientX - desde[0], e.clientY - desde[1]) > 5) return;
    const r = lienzo.getBoundingClientRect(), rayo = new Raycaster();
    rayo.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camara);
    const toque = rayo.intersectObjects([modelo, encofrado?.visible && encofrado].filter(Boolean), false)[0];
    if (!toque) return alElegir(-1);
    alElegir(toque.object === modelo ? toque.batchId : tramos.find((t) => toque.faceIndex * 3 < t.hasta).elemento);
  };
  lienzo.addEventListener('pointerdown', abajo);
  lienzo.addEventListener('pointerup', arriba);

  return {
    cargar(elementos) {
      quitar(modelo); this.encofrar(null);
      const suma = (f) => elementos.reduce((s, e) => s + e.cuerpos.reduce((a, c) => a + f(c), 0), 0);
      modelo = new BatchedMesh(elementos.length, suma((c) => c.v.length / 3), suma((c) => c.t.length), new MeshLambertMaterial({ flatShading: true, side: DoubleSide }));
      cajas = elementos.map((e) => {
        const v = new Float32Array(e.cuerpos.reduce((a, c) => a + c.v.length, 0)), t = new Uint32Array(e.cuerpos.reduce((a, c) => a + c.t.length, 0));
        let iv = 0, it = 0;
        for (const c of e.cuerpos) { v.set(c.v, iv); for (let k = 0; k < c.t.length; k++) t[it + k] = c.t[k] + iv / 3; iv += c.v.length; it += c.t.length; }
        const g = new BufferGeometry().setAttribute('position', new BufferAttribute(v, 3)).setIndex(new BufferAttribute(t, 1));
        modelo.setColorAt(modelo.addInstance(modelo.addGeometry(g)), color.resto);
        return new Box3().setFromBufferAttribute(g.attributes.position);
      });
      // Una pieza suelta a kilómetros no cuenta: con ella en la esfera, los planos de corte taparían la obra.
      const medio = [0, 1, 2].map((k) => cajas.map((c) => (c.min.getComponent(k) + c.max.getComponent(k)) / 2).sort((a, b) => a - b)[cajas.length >> 1] ?? 0);
      cerca = new Box3(new Vector3(...medio).subScalar(LEJOS), new Vector3(...medio).addScalar(LEJOS));
      cajas.filter((c) => cerca.intersectsBox(c)).reduce((a, c) => a.union(c), new Box3()).getBoundingSphere(esfera);
      escena.add(modelo);
    },
    /** @param estado (i) => 'concreto' | 'resto' | 'elegido' | '' (oculto) */
    pintar(estado) {
      for (let i = 0; i < cajas.length; i++) {
        const e = estado(i);
        modelo.setVisibleAt(i, !!e);
        if (e) modelo.setColorAt(i, color[e]);
      }
      if (encofrado) {
        const c = encofrado.geometry.attributes.color;
        for (const t of tramos) { const x = estado(t.elemento) === 'elegido' ? color.elegido : color[t.tipo]; for (let k = t.desde; k < t.hasta; k++) c.setXYZ(k, x.r, x.g, x.b); }
        c.needsUpdate = true;
      }
      dibujar();
    },
    /** @param panos los del servidor · @param indice (e) => índice del elemento en el modelo */
    encofrar(panos, indice) {
      quitar(encofrado); quitar(lineas); encofrado = lineas = null; tramos = [];
      if (!panos) return dibujar();
      const v = [], l = [];
      for (const p of panos) {
        const { anillos, puntos, triangulos } = triangular(p.p), desde0 = v.length / 3;
        for (const k of triangulos) v.push(puntos[k].x, puntos[k].y, puntos[k].z);
        for (const a of anillos) a.forEach((q, i) => { const s = a[(i + 1) % a.length]; l.push(q.x, q.y, q.z, s.x, s.y, s.z); });
        tramos.push({ desde: desde0, hasta: v.length / 3, elemento: indice(p.e), tipo: p.f ? 'fondo' : 'costado' });
      }
      const g = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(v), 3)).setAttribute('color', new BufferAttribute(new Float32Array(v.length), 3));
      encofrado = new Mesh(g, new MeshLambertMaterial({ vertexColors: true, flatShading: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
      lineas = new LineSegments(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(l), 3)), new LineBasicMaterial({ color: '#0b1324' }));
      escena.add(encofrado, lineas);
      return dibujar();
    },
    mostrarEncofrado(si) { if (encofrado) { encofrado.visible = lineas.visible = si; dibujar(); } },
    /** Encuadra los elementos que cumplan `cuales`; sin ninguno, todo el modelo. @param aire 1 = ceñido */
    centrar(cuales, aire = 1) {
      const { clientWidth: w, clientHeight: h } = lienzo.parentElement;   // la cámara puede no saberlo aún
      if (!w || !h) { encuadrar = () => this.centrar(cuales, aire); return; }
      const caja = new Box3(), obra = (c) => cerca.intersectsBox(c);
      cajas.forEach((c, i) => { if (cuales(i) && obra(c)) caja.union(c); });
      if (caja.isEmpty()) cajas.filter(obra).forEach((c) => caja.union(c));
      if (caja.isEmpty()) return;
      const centro = caja.getCenter(new Vector3()), hacia = new Vector3(-0.55, -0.7, 0.5).normalize();
      // Lo justo para que las ocho esquinas de la caja queden dentro de la vista.
      const derecha = new Vector3().crossVectors(camara.up, hacia).normalize(), arriba3 = new Vector3().crossVectors(hacia, derecha);
      const alto = Math.tan((camara.fov * Math.PI) / 360), ancho = (alto * w) / h, p = new Vector3();
      let lejos = 0.5;
      for (let i = 0; i < 8; i++) {
        p.set(i & 1 ? caja.max.x : caja.min.x, i & 2 ? caja.max.y : caja.min.y, i & 4 ? caja.max.z : caja.min.z).sub(centro);
        lejos = Math.max(lejos, p.dot(hacia) + Math.max(Math.abs(p.dot(derecha)) / ancho, Math.abs(p.dot(arriba3)) / alto));
      }
      lejos *= 1.06 * aire;
      camara.position.copy(centro).addScaledVector(hacia, lejos);
      mandos.target.copy(centro); mandos.maxDistance = lejos * 8; mandos.update(); dibujar();
    },
    destruir() {
      cancelAnimationFrame(pedido); tamano.disconnect(); mandos.dispose();
      lienzo.removeEventListener('webglcontextrestored', dibujar); lienzo.removeEventListener('pointerdown', abajo); lienzo.removeEventListener('pointerup', arriba);
      quitar(modelo); quitar(encofrado); quitar(lineas); render.dispose();
    },
  };
}
