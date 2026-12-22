/**
 * Canvas录制配置选项
 */
interface RecordCanvasOptions {
  /** 视频MIME类型，默认为'video/webm' */
  mimeType?: string;
  /** 视频比特率（bps），默认为2.5Mbps */
  videoBitsPerSecond?: number;
  /** 帧率（fps），默认为60 */
  frameRate?: number;
}

/**
 * 录制状态
 */
interface RecordingState {
  /** 是否正在录制 */
  isRecording: boolean;
  /** 录制开始时间 */
  startTime?: number;
  /** MediaRecorder实例 */
  mediaRecorder?: MediaRecorder;
  /** 录制的数据块 */
  chunks: Blob[];
}

/**
 * 录制Canvas内容
 * @param canvas 要录制的Canvas元素
 * @param options 录制选项
 * @returns 包含开始录制、停止录制和获取视频的方法的对象
 */
export function recordCanvas(canvas: HTMLCanvasElement, options: RecordCanvasOptions = {}) {
  // 默认配置
  const {
    mimeType = 'video/webm',
    videoBitsPerSecond = 2500000, // 2.5Mbps
    frameRate = 60,
  } = options;

  // 录制状态
  const state: RecordingState = {
    isRecording: false,
    chunks: [],
  };

  // 验证浏览器支持
  if (!canvas.captureStream) {
    throw new Error('您的浏览器不支持Canvas.captureStream()');
  }

  if (!window.MediaRecorder) {
    throw new Error('您的浏览器不支持MediaRecorder API');
  }

  // 验证MIME类型支持
  if (!MediaRecorder.isTypeSupported(mimeType)) {
    throw new Error(`您的浏览器不支持${mimeType}格式`);
  }

  /**
   * 开始录制
   */
  function startRecording(): void {
    if (state.isRecording) {
      throw new Error('录制已经在进行中');
    }

    // 获取Canvas的媒体流
    const stream = canvas.captureStream(frameRate);

    // 创建MediaRecorder实例
    state.mediaRecorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond,
    });

    // 处理数据可用事件
    state.mediaRecorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        state.chunks.push(event.data);
      }
    };

    // 开始录制
    state.mediaRecorder.start();
    state.isRecording = true;
    state.startTime = Date.now();
  }

  /**
   * 停止录制
   * @returns Promise<void>
   */
  function stopRecording(): Promise<void> {
    if (!state.isRecording || !state.mediaRecorder) {
      throw new Error('没有正在进行的录制');
    }

    return new Promise((resolve, reject) => {
      try {
        state.mediaRecorder!.onstop = () => {
          state.isRecording = false;
          resolve();
        };

        state.mediaRecorder!.stop();
      } catch (error) {
        reject(error);
      }
    });
  }

  /**
   * 获取录制的视频Blob
   * @returns Blob 视频文件
   */
  function getVideo(): Blob {
    if (state.chunks.length === 0) {
      throw new Error('没有可用的录制数据');
    }

    return new Blob(state.chunks, { type: mimeType });
  }

  /**
   * 获取录制时长（毫秒）
   * @returns number
   */
  function getDuration(): number {
    if (!state.startTime) {
      return 0;
    }
    return state.isRecording ? Date.now() - state.startTime : 0;
  }

  /**
   * 清理录制数据
   */
  function clear(): void {
    state.chunks = [];
    state.startTime = undefined;
  }

  return {
    startRecording,
    stopRecording,
    getVideo,
    getDuration,
    clear,
    get isRecording() {
      return state.isRecording;
    },
  };
}
