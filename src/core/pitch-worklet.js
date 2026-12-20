// Two overlapping delay heads; constant-power windows hide the wrap point.
class PolePitch extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [{ name: 'semitones', defaultValue: 0, minValue: -12, maxValue: 12, automationRate: 'k-rate' }]; }
  constructor() { super(); this.buffers=[new Float32Array(8192),new Float32Array(8192)];this.cursor=0;this.phase=0; }
  process(inputs, outputs, parameters) {
    const input=inputs[0], output=outputs[0]; if(!input?.length) return true;
    const pitch=parameters.semitones[0], ratio=Math.pow(2,pitch/12), span=2048;
    for(let i=0;i<output[0].length;i++) {
      for(let c=0;c<output.length;c++) {
        const data=this.buffers[c%2], sample=input[c%input.length][i]||0;data[this.cursor]=sample;
        if(Math.abs(pitch)<.001) {output[c][i]=sample;continue;}
        const read=phase=>{const p=(this.cursor-32-phase*span+8192)%8192;const a=Math.floor(p);return data[a]*(1-(p-a))+data[(a+1)%8192]*(p-a);};
        const other=(this.phase+.5)%1, weight=Math.sin(Math.PI*this.phase)**2;
        output[c][i]=read(this.phase)*weight+read(other)*(1-weight);
      }
      this.cursor=(this.cursor+1)%8192;this.phase=(this.phase+(1-ratio)/span+1)%1;
    }
    return true;
  }
}
registerProcessor('pole-pitch',PolePitch);
