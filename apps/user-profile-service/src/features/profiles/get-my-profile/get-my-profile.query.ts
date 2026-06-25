export class GetMyProfileQuery {
  constructor(
    readonly userId: string,
    readonly email: string | undefined,
    readonly roles: readonly string[],
  ) {}
}
