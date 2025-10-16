package gr.auction.eauction.auth.errors;


public class UsernameAlreadyUsedException extends RuntimeException {
    public UsernameAlreadyUsedException() {
        super("username_taken");
    }
}