export class AppError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 500) {
    super(message);
    this.name = new.target.name;
    this.statusCode = statusCode;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class ValidationError extends AppError {
  constructor(message: string) {
    super(message, 400);
  }
}

export class NotFoundError extends AppError {
  constructor(message: string) {
    super(message, 404);
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(message, 409);
  }
}

export class ForbiddenError extends AppError {
  constructor(message: string) {
    super(message, 403);
  }
}

export class UnprocessableEntityError extends AppError {
  constructor(message: string) {
    super(message, 422);
  }
}

export class ConversationWindowClosedError extends ConflictError {
  constructor(message = 'The 24-hour customer service window is closed for this conversation.') {
    super(message);
  }
}

export class TemplateNotApprovedError extends UnprocessableEntityError {
  constructor(message = 'An approved template is required for this send.') {
    super(message);
  }
}

export class WebhookSignatureError extends ForbiddenError {
  constructor(message = 'Webhook signature verification failed.') {
    super(message);
  }
}

