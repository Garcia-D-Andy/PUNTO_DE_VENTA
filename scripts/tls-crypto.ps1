# ============================================================
# Cifrado local para el paquete de recuperacion TLS.
# Usa AES-256-CBC + HMAC-SHA256 con derivacion PBKDF2-SHA256.
# Formato: "POPEYETLS1" + salt(16) + iv(16) + hmac(32) + cifrado
# ============================================================

function Get-MaterialClavesTls {
  param(
    [string]$Clave,
    [byte[]]$Salt
  )
  $kdf = [System.Security.Cryptography.Rfc2898DeriveBytes]::new(
    $Clave,
    $Salt,
    200000,
    [System.Security.Cryptography.HashAlgorithmName]::SHA256
  )
  try {
    return $kdf.GetBytes(64)
  } finally {
    $kdf.Dispose()
  }
}

function Protect-BytesTls {
  param(
    [byte[]]$Datos,
    [string]$Clave
  )
  if (-not $Clave) { throw "La contrasena de recuperacion TLS esta vacia." }
  $header = [System.Text.Encoding]::ASCII.GetBytes("POPEYETLS1")
  $salt = New-Object byte[] 16
  $iv = New-Object byte[] 16
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try {
    $rng.GetBytes($salt)
    $rng.GetBytes($iv)
  } finally {
    $rng.Dispose()
  }

  $material = Get-MaterialClavesTls -Clave $Clave -Salt $salt
  $encKey = New-Object byte[] 32
  $macKey = New-Object byte[] 32
  [Array]::Copy($material, 0, $encKey, 0, 32)
  [Array]::Copy($material, 32, $macKey, 0, 32)

  $aes = [System.Security.Cryptography.Aes]::Create()
  try {
    $aes.KeySize = 256
    $aes.Mode = [System.Security.Cryptography.CipherMode]::CBC
    $aes.Padding = [System.Security.Cryptography.PaddingMode]::PKCS7
    $aes.Key = $encKey
    $aes.IV = $iv
    $encryptor = $aes.CreateEncryptor()
    try {
      $cifrado = $encryptor.TransformFinalBlock($Datos, 0, $Datos.Length)
    } finally {
      $encryptor.Dispose()
    }
  } finally {
    $aes.Dispose()
  }

  $paraMac = New-Object byte[] (16 + 16 + $cifrado.Length)
  [Array]::Copy($salt, 0, $paraMac, 0, 16)
  [Array]::Copy($iv, 0, $paraMac, 16, 16)
  [Array]::Copy($cifrado, 0, $paraMac, 32, $cifrado.Length)
  $hmac = New-Object System.Security.Cryptography.HMACSHA256(, $macKey)
  try {
    $mac = $hmac.ComputeHash($paraMac)
  } finally {
    $hmac.Dispose()
  }

  $salida = New-Object byte[] ($header.Length + 16 + 16 + 32 + $cifrado.Length)
  $offset = 0
  [Array]::Copy($header, 0, $salida, $offset, $header.Length); $offset += $header.Length
  [Array]::Copy($salt, 0, $salida, $offset, 16); $offset += 16
  [Array]::Copy($iv, 0, $salida, $offset, 16); $offset += 16
  [Array]::Copy($mac, 0, $salida, $offset, 32); $offset += 32
  [Array]::Copy($cifrado, 0, $salida, $offset, $cifrado.Length)
  return ,$salida
}

function Unprotect-BytesTls {
  param(
    [byte[]]$Paquete,
    [string]$Clave
  )
  if (-not $Clave) { throw "La contrasena de recuperacion TLS esta vacia." }
  $header = [System.Text.Encoding]::ASCII.GetBytes("POPEYETLS1")
  if ($null -eq $Paquete -or $Paquete.Length -lt ($header.Length + 16 + 16 + 32 + 16)) {
    throw "El paquete de recuperacion TLS no tiene un formato valido."
  }
  for ($i = 0; $i -lt $header.Length; $i++) {
    if ($Paquete[$i] -ne $header[$i]) {
      throw "El archivo no es un paquete de recuperacion TLS de Expendio Popeye."
    }
  }
  $offset = $header.Length
  $salt = New-Object byte[] 16
  $iv = New-Object byte[] 16
  $macEsperado = New-Object byte[] 32
  [Array]::Copy($Paquete, $offset, $salt, 0, 16); $offset += 16
  [Array]::Copy($Paquete, $offset, $iv, 0, 16); $offset += 16
  [Array]::Copy($Paquete, $offset, $macEsperado, 0, 32); $offset += 32
  $cifrado = New-Object byte[] ($Paquete.Length - $offset)
  [Array]::Copy($Paquete, $offset, $cifrado, 0, $cifrado.Length)

  $material = Get-MaterialClavesTls -Clave $Clave -Salt $salt
  $encKey = New-Object byte[] 32
  $macKey = New-Object byte[] 32
  [Array]::Copy($material, 0, $encKey, 0, 32)
  [Array]::Copy($material, 32, $macKey, 0, 32)

  $paraMac = New-Object byte[] (16 + 16 + $cifrado.Length)
  [Array]::Copy($salt, 0, $paraMac, 0, 16)
  [Array]::Copy($iv, 0, $paraMac, 16, 16)
  [Array]::Copy($cifrado, 0, $paraMac, 32, $cifrado.Length)
  $hmac = New-Object System.Security.Cryptography.HMACSHA256(, $macKey)
  try {
    $macCalculado = $hmac.ComputeHash($paraMac)
  } finally {
    $hmac.Dispose()
  }
  $iguales = $true
  for ($i = 0; $i -lt 32; $i++) {
    if ($macCalculado[$i] -ne $macEsperado[$i]) { $iguales = $false }
  }
  if (-not $iguales) {
    throw "La contrasena de recuperacion TLS es incorrecta o el paquete esta danado."
  }

  $aes = [System.Security.Cryptography.Aes]::Create()
  try {
    $aes.KeySize = 256
    $aes.Mode = [System.Security.Cryptography.CipherMode]::CBC
    $aes.Padding = [System.Security.Cryptography.PaddingMode]::PKCS7
    $aes.Key = $encKey
    $aes.IV = $iv
    $decryptor = $aes.CreateDecryptor()
    try {
      $plano = $decryptor.TransformFinalBlock($cifrado, 0, $cifrado.Length)
    } finally {
      $decryptor.Dispose()
    }
  } catch {
    throw "No se pudo descifrar el paquete TLS. Verifica la contrasena de recuperacion."
  } finally {
    $aes.Dispose()
  }
  return ,$plano
}
