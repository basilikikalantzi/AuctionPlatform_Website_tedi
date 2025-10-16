package gr.auction.eauction.auth.dto;

public record LoginResponse(
  String token,
  UserView user
) {
  public record UserView(Integer id, String username, String role, boolean approved) {}
}
