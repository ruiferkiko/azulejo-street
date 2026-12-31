import { useEffect, useRef } from "react"
import { addPropertyControls, ControlType, useIsStaticRenderer } from "framer"

/**
 * Tile Wall
 * A wall of glazed tiles that turn over under the pointer. Click or tap to send a ripple.
 *
 * @framerSupportedLayoutWidth fixed
 * @framerSupportedLayoutHeight fixed
 * @framerIntrinsicWidth 720
 * @framerIntrinsicHeight 720
 */
export default function TileWall(props) {
    const {
        tileSize = 120,
        front = "rosette",
        back = "star",
        glaze = "#1D4E9E",
        ground = "#F6F1E4",
        accent = "#E2A52B",
        grout = "#D9D2C0",
        reach = 150,
        speed = 1,
        waves = true,
        label = "Decorative wall of painted tiles",
        style,
    } = props
    const box = useRef(null)
    const canvasRef = useRef(null)
    const still = useIsStaticRenderer()
    const colours = [glaze, ground, accent, grout].join("|")

    useEffect(() => {
        const host = box.current
        const canvas = canvasRef.current
        if (!host || !canvas) return
        const gl = canvas.getContext("webgl", { antialias: false, preserveDrawingBuffer: still })
        if (!gl) return // the CSS background stays as the fallback

        const program = link(gl)
        gl.useProgram(program)
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
        gl.enableVertexAttribArray(0)
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
        const u = (name) => gl.getUniformLocation(program, name)
        const at = { size: u("uSize"), tile: u("uTile"), grid: u("uGrid"), px: u("uPx") }
        ;[glaze, ground, accent, grout].forEach((c, i) =>
            gl.uniform3fv(u(["uGlaze", "uGround", "uAccent", "uGrout"][i]), toRgb(c))
        )
        gl.uniform1f(u("uFront"), PATTERNS.indexOf(front))
        gl.uniform1f(u("uBack"), PATTERNS.indexOf(back))

        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
        for (const [k, v] of [
            [gl.TEXTURE_MIN_FILTER, gl.NEAREST],
            [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
            [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
            [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
        ])
            gl.texParameteri(gl.TEXTURE_2D, k, v)

        const calm = still || window.matchMedia("(prefers-reduced-motion: reduce)").matches
        const ripples = []
        const pointer = { x: -1e4, y: -1e4 }
        let cols = 1, rows = 1, tile = tileSize
        let turn = new Float32Array(1), rest = new Float32Array(1), bytes = new Uint8Array(4)
        let frame = 0, last = 0, nextWave = 2.5, clock = 0, visible = true

        const resize = () => {
            const w = host.clientWidth || 1, h = host.clientHeight || 1
            const dpr = Math.min(window.devicePixelRatio || 1, 2)
            canvas.width = Math.round(w * dpr)
            canvas.height = Math.round(h * dpr)
            // An even number of whole tiles across, so the pattern always closes
            cols = Math.max(2, Math.round(w / tileSize / 2) * 2)
            tile = w / cols
            rows = Math.ceil(h / tile)
            turn = new Float32Array(cols * rows)
            rest = new Float32Array(cols * rows)
            bytes = new Uint8Array(cols * rows * 4)
            gl.viewport(0, 0, canvas.width, canvas.height)
            gl.uniform2f(at.size, w, h)
            gl.uniform1f(at.tile, tile)
            gl.uniform2f(at.grid, cols, rows)
            gl.uniform1f(at.px, 1 / dpr / tile)
            draw()
        }

        const draw = () => {
            for (let i = 0; i < turn.length; i++) {
                const t = Math.max(0, Math.min(1, turn[i]))
                bytes[i * 4] = Math.round((t * t * (3 - 2 * t)) * 255)
                bytes[i * 4 + 3] = 255
            }
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
            gl.drawArrays(gl.TRIANGLES, 0, 3)
        }

        const step = (now) => {
            frame = 0
            const dt = Math.min(0.05, (now - last) / 1000 || 0.016) * speed
            last = now
            clock += dt
            if (waves && clock > nextWave) {
                ripples.push({ x: Math.random() * cols * tile, y: Math.random() * rows * tile, r: 0 })
                nextWave = clock + 5 + Math.random() * 3
            }
            for (const ripple of ripples) ripple.r += dt * tile * 7
            while (ripples.length && ripples[0].r > (cols + rows) * tile) ripples.shift()
            for (let i = 0; i < turn.length; i++) {
                const x = ((i % cols) + 0.5) * tile
                const y = (Math.floor(i / cols) + 0.5) * tile
                if (Math.hypot(pointer.x - x, pointer.y - y) < reach) rest[i] = 0.9
                for (const ripple of ripples)
                    if (Math.abs(Math.hypot(ripple.x - x, ripple.y - y) - ripple.r) < tile * 0.5) rest[i] = 0.55
                rest[i] = Math.max(0, rest[i] - dt)
                const goal = rest[i] > 0 ? 1 : 0
                turn[i] += Math.sign(goal - turn[i]) * Math.min(Math.abs(goal - turn[i]), dt * 1.9)
            }
            draw()
            if (visible) frame = requestAnimationFrame(step)
        }

        const place = (e) => {
            const r = canvas.getBoundingClientRect()
            pointer.x = ((e.clientX - r.left) / r.width) * host.clientWidth
            pointer.y = ((e.clientY - r.top) / r.height) * host.clientHeight
        }
        const leave = () => (pointer.x = pointer.y = -1e4)
        const press = (e) => {
            place(e)
            ripples.push({ x: pointer.x, y: pointer.y, r: 0 })
            if (e.pointerType === "touch") leave()
        }

        const sizes = new ResizeObserver(resize)
        sizes.observe(host)
        resize()
        let watch
        if (!calm) {
            host.addEventListener("pointermove", place)
            host.addEventListener("pointerleave", leave)
            host.addEventListener("pointerdown", press)
            watch = new IntersectionObserver(([entry]) => {
                visible = entry.isIntersecting
                if (visible && !frame) frame = requestAnimationFrame(step)
            })
            watch.observe(host)
        }
        return () => {
            visible = false
            cancelAnimationFrame(frame)
            sizes.disconnect()
            watch?.disconnect()
            host.removeEventListener("pointermove", place)
            host.removeEventListener("pointerleave", leave)
            host.removeEventListener("pointerdown", press)
        }
    }, [tileSize, front, back, colours, reach, speed, waves, still])

    return (
        <div
            ref={box}
            role="img"
            aria-label={label}
            style={{ position: "relative", overflow: "hidden", background: ground, touchAction: "pan-y", ...style }}
        >
            <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
        </div>
    )
}

const PATTERNS = ["rosette", "star", "bloom", "diamond", "plain"]

function toRgb(value) {
    const c = document.createElement("canvas").getContext("2d")
    c.fillStyle = value
    c.fillRect(0, 0, 1, 1)
    return Array.from(c.getImageData(0, 0, 1, 1).data.slice(0, 3), (n) => n / 255)
}

function link(gl) {
    const program = gl.createProgram()
    for (const [type, source] of [
        [gl.VERTEX_SHADER, "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}"],
        [gl.FRAGMENT_SHADER, FRAGMENT],
    ]) {
        const shader = gl.createShader(type)
        gl.shaderSource(shader, source)
        gl.compileShader(shader)
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(shader))
        gl.attachShader(program, shader)
    }
    gl.bindAttribLocation(program, 0, "p")
    gl.linkProgram(program)
    return program
}

const FRAGMENT = `
precision highp float;
uniform vec2 uSize, uGrid;
uniform float uTile, uPx, uFront, uBack;
uniform vec3 uGlaze, uGround, uAccent, uGrout;
uniform sampler2D uTurn;

float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
float ink(float d){ return 1.-smoothstep(-uPx,uPx,d); }
float ring(float r,float at,float w){ return ink(abs(r-at)-w); }
// One petal: two circles that overlap, pointing along +x from 0 to len
float petal(vec2 p,float len,float fat){
  p.x-=len*.5; float h=len*.5; float k=(h*h-fat*fat)/(2.*fat);
  return length(vec2(p.x,abs(p.y)+k))-(k+fat);
}
vec2 fold(vec2 p,float n){
  float a=atan(p.y,p.x), s=6.2831853/n; a=mod(a+s*.5,s)-s*.5; return length(p)*vec2(cos(a),sin(a));
}
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }

// q runs 0..1 from the corner where four tiles meet to the opposite corner
vec3 paint(vec2 q,float kind,vec2 id){
  float wash=.74+.36*noise(q*7.+id*3.1)+.12*noise(q*31.+id);
  vec3 blue=mix(uGround,uGlaze,clamp(wash,0.,1.));
  vec3 gold=mix(uGround,uAccent,clamp(wash+.08,0.,1.));
  vec3 c=uGround*(.985+.03*noise(q*4.+id*7.));
  float r=length(q); vec2 o=1.-q; float ro=length(o);
  if(kind<.5){
    c=mix(c,blue,ring(r,.93,.022));
    c=mix(c,blue,ink(petal(fold(rot(.3926991)*q,8.),.84,.135)));
    c=mix(c,uGround,ink(petal(fold(rot(.3926991)*q,8.)-vec2(.2,0.),.5,.05)));
    c=mix(c,gold,ink(petal(fold(q,8.)-vec2(.42,0.),.42,.07)));
    c=mix(c,gold,ink(r-.13)); c=mix(c,blue,ring(r,.15,.02));
    c=mix(c,blue,ink(ro-.34)); c=mix(c,uGround,ink(ro-.27));
    c=mix(c,blue,ink(petal(fold(rot(.7853982)*o,4.),.25,.06)));
  } else if(kind<1.5){
    vec2 s=fold(q,8.);
    float star=dot(s-vec2(.86,0.),normalize(vec2(.55,1.)));
    star=max(star,dot(vec2(s.x,-s.y)-vec2(.86,0.),normalize(vec2(.55,1.))));
    c=mix(c,gold,ink(star)); c=mix(c,uGround,ink(star+.07)); c=mix(c,blue,ink(star+.11));
    c=mix(c,uGround,ink(r-.3)); c=mix(c,gold,ink(petal(s,.27,.06)));
    c=mix(c,blue,ink(ro-.3)); c=mix(c,gold,ink(ro-.2)); c=mix(c,uGround,ink(ro-.1));
  } else if(kind<2.5){
    c=mix(c,blue,ink(r-.95)); c=mix(c,uGround,ring(r,.86,.018));
    c=mix(c,uGround,ink(petal(fold(q,8.)-vec2(.14,0.),.64,.15)));
    c=mix(c,gold,ink(petal(fold(q,8.)-vec2(.24,0.),.44,.08)));
    c=mix(c,uGround,ink(length(fold(rot(.3926991)*q,8.)-vec2(.68,0.))-.045));
    c=mix(c,gold,ink(r-.12)); c=mix(c,gold,ink(petal(fold(rot(.7853982)*o,4.),.36,.09)));
  } else if(kind<3.5){
    float d=abs(q.x+q.y-1.);
    c=mix(c,blue,ink(q.x+q.y-.94)); c=mix(c,uGround,ink(q.x+q.y-.6));
    c=mix(c,gold,ink(q.x+q.y-.52)); c=mix(c,uGround,ink(q.x+q.y-.3)); c=mix(c,blue,ink(q.x+q.y-.22));
    c=mix(c,gold,ink(d-.012)*step(.94,q.x+q.y)); c=mix(c,blue,ink(o.x+o.y-.3));
  } else c=blue;
  return c;
}

void main(){
  float dpr=1./(uPx*uTile);
  vec2 p=vec2(gl_FragCoord.x/dpr,uSize.y-gl_FragCoord.y/dpr)/uTile;
  vec2 id=floor(p), f=fract(p)-.5;
  float t=texture2D(uTurn,(id+.5)/uGrid).r;
  float a=t*3.14159265, s=cos(a), side=step(0.,s);
  // Half the wall turns sideways, half turns top to bottom
  float axis=mod(id.x+id.y,2.);
  float lean=sin(a);
  vec2 g=axis<.5?f:f.yx;
  g.y/=1.+g.x*sign(s)*lean*.45;
  g.x/=max(abs(s),.001);
  vec2 face=axis<.5?g:g.yx;
  float edge=max(abs(face.x),abs(face.y))-.488;
  vec3 c=uGrout*(.94+.1*noise(p*40.));
  c*=1.-.2*lean*smoothstep(.75,.0,length(f));
  // Fold every tile to its shared corner so four of them close a flower
  vec2 q=face+.5; q=mix(1.-q,q,mod(id,2.));
  vec3 tile=paint(clamp(q,0.,1.),side>.5?uFront:uBack,id+side*17.);
  float bevel=smoothstep(-.03,0.,edge);
  float shine=pow(max(0.,1.-abs(dot(face,vec2(.7,.7))+.55-lean*1.5)*3.),3.)*.22*lean;
  tile*=.96+.06*hash(id+3.);
  tile*=mix(1.,.72+.28*abs(s),lean);
  tile+=bevel*(face.y<face.x*-1.?.07:-.09)+shine;
  tile+=.035*smoothstep(.5,0.,length(face-vec2(-.22,-.25)));
  gl_FragColor=vec4(mix(c,tile,1.-smoothstep(-uPx,uPx,edge)),1.);
}`

addPropertyControls(TileWall, {
    front: { type: ControlType.Enum, title: "Front", options: PATTERNS, optionTitles: ["Rosette", "Star", "Bloom", "Diamond", "Plain"], defaultValue: "rosette" },
    back: { type: ControlType.Enum, title: "Back", options: PATTERNS, optionTitles: ["Rosette", "Star", "Bloom", "Diamond", "Plain"], defaultValue: "star" },
    glaze: { type: ControlType.Color, title: "Glaze", defaultValue: "#1D4E9E" },
    ground: { type: ControlType.Color, title: "Ground", defaultValue: "#F6F1E4" },
    accent: { type: ControlType.Color, title: "Accent", defaultValue: "#E2A52B" },
    grout: { type: ControlType.Color, title: "Grout", defaultValue: "#D9D2C0" },
    tileSize: { type: ControlType.Number, title: "Tile size", min: 40, max: 320, step: 1, unit: "px", defaultValue: 120, description: "Rounded so an even number of tiles fits the width." },
    reach: { type: ControlType.Number, title: "Reach", min: 0, max: 500, step: 5, unit: "px", defaultValue: 150, description: "How far from the pointer tiles turn over." },
    speed: { type: ControlType.Number, title: "Speed", min: 0.2, max: 3, step: 0.1, defaultValue: 1 },
    waves: { type: ControlType.Boolean, title: "Waves", defaultValue: true, description: "Send a quiet ripple every few seconds." },
    label: { type: ControlType.String, title: "Alt text", defaultValue: "Decorative wall of painted tiles" },
})
