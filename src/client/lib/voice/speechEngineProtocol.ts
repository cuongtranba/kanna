export type SpeechEngineRequest =
  | { readonly type: "load"; readonly language: string; readonly engine: ArrayBuffer; readonly model: ArrayBuffer; readonly vad: ArrayBuffer }
  | { readonly type: "start"; readonly language: string }
  | { readonly type: "audio"; readonly pcm: Float32Array }
  | { readonly type: "finish" }

export type SpeechEngineReply =
  | { readonly type: "loaded" }
  | { readonly type: "events"; readonly events: string }
  | { readonly type: "finished"; readonly events: string }
  | { readonly type: "error"; readonly message: string }
