/* The slice of `ogl` that hero-backdrop-gl.ts uses. The package's own typings import siblings without
   file extensions, which NodeNext cannot resolve, so the four classes are declared here instead. */
declare module 'ogl' {
  export interface OGLRenderingContext extends WebGL2RenderingContext {
    renderer: Renderer;
    canvas: HTMLCanvasElement;
  }

  export interface RendererOptions {
    canvas?: HTMLCanvasElement;
    width?: number;
    height?: number;
    dpr?: number;
    alpha?: boolean;
    depth?: boolean;
    stencil?: boolean;
    antialias?: boolean;
    premultipliedAlpha?: boolean;
    preserveDrawingBuffer?: boolean;
    powerPreference?: 'default' | 'low-power' | 'high-performance';
    autoClear?: boolean;
    webgl?: 1 | 2;
  }

  export class Renderer {
    constructor(options?: RendererOptions);
    gl: OGLRenderingContext;
    dpr: number;
    setSize(width: number, height: number): void;
    render(options: { scene: Mesh; camera?: unknown; clear?: boolean }): void;
  }

  export class Triangle {
    constructor(gl: OGLRenderingContext);
  }

  export interface UniformValue {
    value: unknown;
  }

  export interface ProgramOptions {
    vertex: string;
    fragment: string;
    uniforms?: Record<string, UniformValue>;
    transparent?: boolean;
    cullFace?: number | null;
    frontFace?: number;
    depthTest?: boolean;
    depthWrite?: boolean;
  }

  export class Program {
    constructor(gl: OGLRenderingContext, options: ProgramOptions);
    uniforms: Record<string, UniformValue>;
  }

  export class Mesh {
    constructor(gl: OGLRenderingContext, options: { geometry: Triangle; program: Program });
  }
}
