# Ejecutar en un proceso nuevo de PowerShell 7. No reutiliza instancias ni datos.
#Requires -Version 7.0
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../../..')).Path
$api = Join-Path $root 'backend/Cinepolis.API/bin/Release/net8.0/Cinepolis.API.dll'
$race = Join-Path $PSScriptRoot 'bin/Release/net8.0/ClubRace.dll'
foreach ($file in $api,$race) { if (!(Test-Path -LiteralPath $file)) { throw "Compila Release antes de ejecutar: $file" } }
$ports = [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port
if (55489 -in $ports -or 55490 -in $ports) { throw 'Un puerto de QA está ocupado. No se utilizará la instancia existente.' }
$id = [guid]::NewGuid().ToString('N')
$temp = [IO.Path]::GetTempPath()
$work = Join-Path $temp "cinepolis-qa-$id"
$data = Join-Path $work 'pgdata'
$null = New-Item -ItemType Directory -Path $work
$env:PGPASSWORD = [guid]::NewGuid().ToString('N')
$pg = @('-h','127.0.0.1','-p','55489','-U','qa')
function Check([string]$step) { if ($LASTEXITCODE -ne 0) { throw "Falló $step (código $LASTEXITCODE)" } }
function Set-TestDay([int]$day) {
    $now = [DateTime]::UtcNow
    # La sesión SQL queda en el día requerido al mediodía para evitar cruces de medianoche.
    $hours = 24 * ((7 + [int]$now.DayOfWeek - $day) % 7) + $now.Hour - 12
    $env:PGTZ = "QAT$hours"
}
function Run-Http([string]$suite) {
    $db = "qa_${suite}_$id"
    createdb @pg $db
    Check 'crear base aislada'
    $files = @('-f',"$PSScriptRoot/fixture.sql",'-f',"$PSScriptRoot/http-fixture.sql")
    if ($suite -eq 'club') { $files += @('-f',"$PSScriptRoot/club-weekday.sql") }
    elseif ($suite -eq 'puntos') { $files += @('-f',"$PSScriptRoot/puntos.sql") }
    else { $files += @('-f',"$root/backend/sql/propuesta_seguimiento_orden.sql") }
    psql -X -q @pg -d $db -v ON_ERROR_STOP=1 @files
    Check 'preparar datos'
    $env:ConnectionStrings__CinepolisDb = "Host=127.0.0.1;Port=55489;Username=qa;Database=$db;Password=$env:PGPASSWORD;Timezone=$env:PGTZ"
    $svc = Start-Process dotnet -ArgumentList @("`"$api`"",'--urls','http://127.0.0.1:55490') -WorkingDirectory $work -WindowStyle Hidden -PassThru -RedirectStandardOutput "$work/$suite.out" -RedirectStandardError "$work/$suite.err"
    try {
        $ok = $false
        for ($i=0; $i -lt 50 -and !$svc.HasExited; $i++) {
            try { $ok = (Invoke-WebRequest 'http://127.0.0.1:55490/api/v1/health' -TimeoutSec 2).StatusCode -eq 200 } catch {}
            if ($ok) { break }
            Start-Sleep -Milliseconds 200
        }
        if (!$ok -or $svc.HasExited) { throw "No se inició la API de $suite." }
        node "$PSScriptRoot/http-$suite.cjs"
        Check "HTTP $suite"
        if ($suite -eq 'club') {
            psql -X -q @pg -d $db -v ON_ERROR_STOP=1 -f "$PSScriptRoot/verificar-club.sql"
            Check 'persistencia Club'
        } elseif ($suite -eq 'purchases') {
            $porciones = psql -X -A -t @pg -d $db -v ON_ERROR_STOP=1 -c @'
                SELECT string_agg(p.opcion_id::text || '=' || p.porcentaje::text, ',' ORDER BY p.opcion_id)
                FROM public.personalizacion_venta p
                JOIN public.detalle_venta_producto d ON d.detalle_producto_id = p.detalle_venta_producto_id
                WHERE d.producto_id = 90;
'@
            Check 'porciones de ICEE'
            if ($porciones -ne '9101=50.00,9102=50.00') { throw 'El checkout no conservó las dos mitades del ICEE.' }
            Write-Output 'PASS persistencia ICEE Acaya: cada sabor conserva el 50%'
        }
    } catch {
        Get-Content -LiteralPath "$work/$suite.out", "$work/$suite.err" -Tail 35
        throw
    } finally {
        if (!$svc.HasExited) { $svc.Kill(); $svc.WaitForExit() }
        $svc.Dispose()
    }
}
$started = $false
try {
    $pwfile = Join-Path $work 'init.pass'
    [IO.File]::WriteAllText($pwfile,$env:PGPASSWORD)
    try {
        initdb -D $data -U qa -A scram-sha-256 "--pwfile=$pwfile" --encoding=UTF8 --no-locale | Out-Null
        Check 'inicializar clúster desechable'
    } finally { Remove-Item -LiteralPath $pwfile }
    pg_ctl -D $data -l "$work/postgres.log" -o '-p 55489 -h 127.0.0.1' -w start
    Check 'iniciar PostgreSQL de prueba'
    $started = $true
    Set-TestDay 2
    $env:CLUB_QA_TIMEZONE = $env:PGTZ
    $env:CLUB_QA_RUN = $id
    createdb @pg "club_race_test_$id"
    Check 'crear base de concurrencia'
    dotnet $race
    Check 'concurrencia'
    Set-TestDay 1
    $env:ASPNETCORE_ENVIRONMENT = 'Development'
    $env:Jwt__ClaveBase64 = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
    foreach ($op in 'Preparar','Entregar','Acceder','Refill') {
        [Environment]::SetEnvironmentVariable("Canjes__Claves__1__$op",[guid]::NewGuid().ToString('N'))
    }
    $env:Dulceria__ExclusionesWeb__0__ComplejoId='1'
    $env:Dulceria__ExclusionesWeb__0__Productos__0='2'
    $env:Club__Lunes__PromocionId='2'
    $env:Club__Lunes__Ofertas__0__FuncionId='1'
    $env:Club__Lunes__Ofertas__0__TipoBoletoId='1'
    $env:Club__Lunes__Ofertas__0__PrecioPorBoleto='75'
    $env:Club__Lunes__Ofertas__0__Alimentos__0__ProductoId='3'
    $env:Club__Lunes__Ofertas__0__Alimentos__0__Cantidad='1'
    $env:Club__Lunes__Ofertas__0__Alimentos__0__PrecioUnitario='95'
    $env:Club__PromocionesConVisita__0='2'
    $env:Club__PromocionesConVisita__1='5'
    $codes = 'bienvenida','cumpleanos','boletos_semestre'
    for ($i=0;$i -lt $codes.Length;$i++) {
        $p = "Club__OfertasBoleto__${i}__"
        [Environment]::SetEnvironmentVariable($p+'Codigo',$codes[$i])
        [Environment]::SetEnvironmentVariable($p+'PromocionId',[string](3+$i))
        [Environment]::SetEnvironmentVariable($p+'FuncionId','1')
        [Environment]::SetEnvironmentVariable($p+'TipoBoletoId','1')
        [Environment]::SetEnvironmentVariable($p+'Precio',('100','100','70')[$i])
    }
    $env:Club__Refills__0__ProductoId='4'
    $env:Club__Refills__0__ComplejoId='1'
    $env:Club__Refills__0__PromocionId='6'
    $env:Club__Refills__0__Precio='20'
    for ($i=1; $i -le 2; $i++) {
        $p = "Club__Refills__${i}__"
        [Environment]::SetEnvironmentVariable($p+'ComplejoId','1')
        [Environment]::SetEnvironmentVariable($p+'ProductoId','4')
        [Environment]::SetEnvironmentVariable($p+'PromocionId','6')
        [Environment]::SetEnvironmentVariable($p+'Precio','20')
        [Environment]::SetEnvironmentVariable($p+'Opciones__0',[string](40+$i))
    }
    Run-Http 'club'
    Run-Http 'purchases'
    Run-Http 'puntos'
} finally {
    if ($started) {
        pg_ctl -D $data -m fast -w stop
        Check 'detener PostgreSQL de prueba'
    }
    $actual = (Resolve-Path -LiteralPath $work).Path
    if ($actual -eq [IO.Path]::GetFullPath((Join-Path $temp "cinepolis-qa-$id")) -and !(Test-Path "$data/postmaster.pid")) {
        Remove-Item -LiteralPath $actual -Recurse -Force
    }
}
