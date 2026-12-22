#version 300 es
precision mediump float;
uniform vec4 tint;
layout(location = 0) out vec4 color;

void main() {
  color = vec4(tint.rgb * 0.5, 1.0);
}
