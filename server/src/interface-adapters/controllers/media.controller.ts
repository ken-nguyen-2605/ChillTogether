import type {
  GetMediaSuggestionsUseCase,
  SearchMediaUseCase,
} from '../../application-business-rules/usecases/index.js';
import type { HttpResponse } from '../presenters/response.presenter.js';

/**
 * Layer 3 (Interface Adapters): Media discovery HTTP controller.
 */
export class MediaController {
  constructor(
    private readonly searchMediaUseCase: SearchMediaUseCase,
    private readonly getMediaSuggestionsUseCase: GetMediaSuggestionsUseCase,
  ) {}

  async search(input: { query?: string; typeFilter?: string }): Promise<HttpResponse> {
    const result = await this.searchMediaUseCase.execute(input);
    return { statusCode: 200, body: result };
  }

  async suggestions(input: { query?: string }): Promise<HttpResponse> {
    const result = await this.getMediaSuggestionsUseCase.execute(input);
    return { statusCode: 200, body: result };
  }
}
