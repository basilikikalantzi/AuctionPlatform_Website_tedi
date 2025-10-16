package gr.auction.eauction.auth.errors;

public class EmailAlreadyUsedException extends RuntimeException {
    public EmailAlreadyUsedException() {
        super("email_used");
    }
}
