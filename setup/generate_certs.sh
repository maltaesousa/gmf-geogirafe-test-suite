# Generates the HTTPS certificate of the front (HAProxy), signed by a local certificate authority.
# The CA is trusted by Windows (install.ps1), the browsers then accept the certificate like in production,
# which is required by the service worker of GeoGirafe (used by the authentication).
#
# Run in a container with openssl, the certificates directory mounted on /certs:
#   sh generate_certs.sh <host name>
# The CA (ca.crt, ca.key) is kept if it exists, so it has to be trusted only once.
# Output: /certs/front.pem, the certificate followed by its key (HAProxy format).

set -eu

host="$1"
cd /certs

if [ ! -f ca.key ] || [ ! -f ca.crt ]; then
  echo "Creating the certificate authority..."
  openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 3650 \
    -keyout ca.key -out ca.crt \
    -subj '/O=GeoMapFish test suite/CN=GeoMapFish test suite local CA' \
    -addext 'basicConstraints=critical,CA:TRUE' \
    -addext 'keyUsage=critical,keyCertSign,cRLSign'
fi

echo "Creating the certificate of ${host}..."
cat > front.ext <<EOF
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=DNS:${host},DNS:localhost,IP:127.0.0.1
EOF
openssl req -newkey rsa:2048 -nodes -sha256 -keyout front.key -out front.csr -subj "/CN=${host}"
openssl x509 -req -sha256 -days 825 -in front.csr -CA ca.crt -CAkey ca.key -CAcreateserial \
  -extfile front.ext -out front.crt
cat front.crt front.key > front.pem
rm front.csr front.ext
