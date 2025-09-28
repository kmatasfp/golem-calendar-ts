import {
  BaseAgent,
  agent,
  prompt,
  description,
  atomically,
} from '@golemcloud/golem-ts-sdk';
import {
  send as sendToLLM
} from 'golem:llm/llm@1.0.0'
import { transcribe } from 'golem:stt/transcription@1.0.0';
import { AudioFormat, TranscriptionResult } from 'golem:stt/types@1.0.0';
import { Buffer } from 'buffer';

type MeetingTranscription = {
  transcript: TranscriptionResult;
  summary: string;
}

type MeetingDetails = {
  name: string;
  format: string;
  audio: string; // base64 encoded audio
}

@agent()
class TranscriptionAgent extends BaseAgent {

  @prompt("What meeting to you want to transcribe?")
  @description("This method allows you to transcribe a meeting and summarize it for you")
  async transcribeMeeting(meetingDetails: MeetingDetails): Promise<MeetingTranscription> {

    const transcriptionRequest = {
      requestId: meetingDetails.name,
      audio: this.base64ToUint8Array(meetingDetails.audio),
      config: {
        format: meetingDetails.format as AudioFormat
      }
    }

    const transcriptionResult = transcribe(transcriptionRequest)

    const llmResponse = atomically(() => {
      let result = sendToLLM(
        [
          {
            role: "assistant",
            name: "summary-agent",
            content: [
              {
                tag: "text",
                val: `
                  I'm summarizing a meeting "${meetingDetails.name}",
                  Your job is to be a assistant and provide me summary of the meeting.
                  At the bottom is meeting transcription in JSON format. It is potentially multi channel transcription, where each channel has its own transcription.
                  Each channel transcription is divided into segments/utterances, where each segment has its own transcription and speaker information.

                  Transcription: ${JSON.stringify(transcriptionResult)}
                `
              }
            ]
          }
        ],
        {
          model: "gpt-5-mini",
          tools: [],
          toolChoice: undefined,
          stopSequences: undefined,
          maxTokens: undefined,
          temperature: undefined,
          providerOptions: []
        }
      )

      if (result.tag != 'message') {
        throw "Unexpected chatevent tag from llm"
      }

      let content = result.val.content[0]

      if (content == null || content.tag != 'text') {
        throw "Didn't receive expected text response from llm"
      }

      return content.val
    })

    return {
      transcript: transcriptionResult,
      summary: llmResponse
    }
  }

  private base64ToUint8Array(base64: string): Uint8Array {
    const buffer = Buffer.from(base64, 'base64');
    return new Uint8Array(buffer);
  }
}
